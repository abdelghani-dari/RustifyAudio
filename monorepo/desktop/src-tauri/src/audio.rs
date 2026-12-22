use crate::protocol::{SharedBridgeState, SAMPLE_RATE};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, Device, SampleFormat, SampleRate, Stream, StreamConfig};
use ringbuf::traits::{Consumer, Observer};
use ringbuf::HeapCons;
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::Arc;

/// Maximum pre-allocated ring buffer capacity (250 ms at 48 kHz stereo = 24,000 i16 samples).
pub const RING_BUFFER_CAPACITY_SAMPLES: usize = (SAMPLE_RATE as usize / 4) * 2;

#[derive(Debug, Clone, Serialize)]
pub struct AudioDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

/// Enumerates all Windows WASAPI output endpoints visible to `cpal`.
pub fn list_output_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    let host = cpal::default_host();
    let default_name = host
        .default_output_device()
        .and_then(|d| d.name().ok())
        .unwrap_or_default();

    let devices = host
        .output_devices()
        .map_err(|e| format!("Failed to enumerate WASAPI output devices: {e}"))?;

    let mut result = Vec::new();
    for (idx, dev) in devices.enumerate() {
        let name = dev
            .name()
            .unwrap_or_else(|_| format!("Output Device {}", idx + 1));
        let is_default = !default_name.is_empty() && name == default_name;
        result.push(AudioDeviceInfo {
            id: name.clone(),
            name,
            is_default,
        });
    }

    if result.is_empty() {
        return Err("No audio output devices found on this PC.".into());
    }

    // Keep the default Windows output device first for fast selection.
    result.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.cmp(&b.name)));
    Ok(result)
}

fn find_device(device_id: Option<&str>) -> Result<Device, String> {
    let host = cpal::default_host();
    if let Some(target) = device_id {
        if let Ok(devices) = host.output_devices() {
            for dev in devices {
                if dev.name().ok().as_deref() == Some(target) {
                    return Ok(dev);
                }
            }
        }
    }
    host.default_output_device()
        .ok_or_else(|| "No default WASAPI output device available.".to_string())
}

/// Zero-allocation audio playback consumer state owned exclusively by the WASAPI callback thread.
struct PlaybackCursor {
    cons: HeapCons<i16>,
    state: Arc<SharedBridgeState>,
    channels: usize,
    priming: bool,
    smoothed_gain: f32,
}

impl PlaybackCursor {
    #[inline]
    fn pull_next_f32(&mut self) -> f32 {
        let target_ms = self.state.target_buffer_ms.load(Ordering::Relaxed).clamp(5, 50) as usize;
        let target_samples = (SAMPLE_RATE as usize * target_ms / 1000) * self.channels;
        // Trim only when excess latency exceeds target + 12 ms to absorb normal Wi-Fi jitter
        // while keeping clock drift strictly bounded.
        let max_samples = target_samples + ((SAMPLE_RATE as usize * 12 / 1000) * self.channels);

        let available = self.cons.occupied_len();

        // Update fill telemetry once per audio block in the outer loop; handle priming here.
        if self.priming {
            if available >= target_samples {
                self.priming = false;
            } else {
                return 0.0;
            }
        }

        if available > max_samples {
            let excess_frames = (available - target_samples) / self.channels;
            let _ = self.cons.skip(excess_frames * self.channels);
        }

        let raw = match self.cons.try_pop() {
            Some(s) => s as f32 / 32768.0,
            None => {
                // Underrun: re-enter priming state so playback waits cleanly for target buffer
                // instead of stuttering on every single sample.
                self.priming = true;
                self.state.underruns.fetch_add(1, Ordering::Relaxed);
                0.0
            }
        };

        let target_gain = if self.state.muted.load(Ordering::Relaxed) {
            0.0
        } else {
            self.state.volume()
        };

        // 1-pole zipper-free gain smoothing (~2 ms time constant at 48 kHz).
        self.smoothed_gain += (target_gain - self.smoothed_gain) * 0.01;
        (raw * self.smoothed_gain).clamp(-1.0, 1.0)
    }

    #[inline]
    fn publish_fill(&self) {
        let frames = (self.cons.occupied_len() / self.channels) as u32;
        self.state
            .buffer_fill_frames
            .store(frames, Ordering::Relaxed);
    }
}

/// Builds and starts a low-latency WASAPI output stream draining the lock-free ring buffer.
pub fn start_output_stream_resilient(
    device_id: Option<&str>,
    cons: HeapCons<i16>,
    state: Arc<SharedBridgeState>,
) -> Result<(Stream, u8), String> {
    let device = find_device(device_id)?;
    let default_cfg = device
        .default_output_config()
        .map_err(|e| format!("Failed to query default output config: {e}"))?;

    let sample_format = default_cfg.sample_format();
    let channels = default_cfg.channels().clamp(1, 2);
    state.output_channels.store(channels as u8, Ordering::Relaxed);

    let config = StreamConfig {
        channels,
        sample_rate: SampleRate(SAMPLE_RATE),
        buffer_size: BufferSize::Default,
    };

    let mut cursor = PlaybackCursor {
        cons,
        state: Arc::clone(&state),
        channels: channels as usize,
        priming: true,
        smoothed_gain: if state.muted.load(Ordering::Relaxed) {
            0.0
        } else {
            state.volume()
        },
    };

    let err_fn = |err| {
        eprintln!("[rustifyAudio] WASAPI stream error: {err}");
    };

    let stream = match sample_format {
        SampleFormat::F32 => device
            .build_output_stream(
                &config,
                move |data: &mut [f32], _: &cpal::OutputCallbackInfo| {
                    for sample in data.iter_mut() {
                        *sample = cur_pull(&mut cursor);
                    }
                    cursor.publish_fill();
                },
                err_fn,
                None,
            )
            .map_err(|e| format!("Failed to build F32 WASAPI stream: {e}"))?,
        SampleFormat::I16 => device
            .build_output_stream(
                &config,
                move |data: &mut [i16], _: &cpal::OutputCallbackInfo| {
                    for sample in data.iter_mut() {
                        *sample = (cur_pull(&mut cursor) * 32767.0) as i16;
                    }
                    cursor.publish_fill();
                },
                err_fn,
                None,
            )
            .map_err(|e| format!("Failed to build I16 WASAPI stream: {e}"))?,
        SampleFormat::U16 => device
            .build_output_stream(
                &config,
                move |data: &mut [u16], _: &cpal::OutputCallbackInfo| {
                    for sample in data.iter_mut() {
                        let norm = (cur_pull(&mut cursor) * 0.5 + 0.5).clamp(0.0, 1.0);
                        *sample = (norm * u16::MAX as f32) as u16;
                    }
                    cursor.publish_fill();
                },
                err_fn,
                None,
            )
            .map_err(|e| format!("Failed to build U16 WASAPI stream: {e}"))?,
        other => return Err(format!("Unsupported WASAPI sample format: {other:?}")),
    };

    stream
        .play()
        .map_err(|e| format!("Failed to start WASAPI playback stream: {e}"))?;

    Ok((stream, channels as u8))
}

#[inline]
fn cur_pull(cursor: &mut PlaybackCursor) -> f32 {
    cursor.pull_next_f32()
}
