mod audio;
mod network;
mod protocol;
mod updater;

use audio::{list_output_devices, start_output_stream_resilient, AudioDeviceInfo, RING_BUFFER_CAPACITY_SAMPLES};
use cpal::Stream;
use network::spawn_udp_receiver;
use protocol::{QrPairingPayload, SharedBridgeState, DEFAULT_UDP_PORT, SAMPLE_RATE};
use qrcode::render::svg;
use qrcode::QrCode;
use rand::distributions::Alphanumeric;
use rand::{thread_rng, Rng};
use ringbuf::traits::Split;
use ringbuf::HeapRb;
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, State};
use updater::UpdateInfo;

struct ActiveSession {
    _audio_stream: Stream,
    udp_thread: Option<JoinHandle<()>>,
    shared: Arc<SharedBridgeState>,
}

// `cpal::Stream` is kept strictly behind a Mutex and dropped cleanly on the main command path.
unsafe impl Send for ActiveSession {}

struct AppController {
    lan_ip: String,
    port: u16,
    token: String,
    channels: u8,
    target_buffer_ms: u32,
    volume: f32,
    muted: bool,
    selected_device_id: Option<String>,
    active: Option<ActiveSession>,
}

impl AppController {
    fn new() -> Self {
        let lan_ip = local_ip_address::local_ip()
            .map(|ip| ip.to_string())
            .unwrap_or_else(|_| "127.0.0.1".to_string());

        Self {
            lan_ip,
            port: DEFAULT_UDP_PORT,
            token: generate_session_token(),
            channels: 2,
            target_buffer_ms: 40,
            volume: 0.50,
            muted: false,
            selected_device_id: None,
            active: None,
        }
    }

    fn stop_internal(&mut self) {
        if let Some(mut session) = self.active.take() {
            session.shared.stop_flag.store(true, Ordering::Release);
            if let Some(handle) = session.udp_thread.take() {
                let _ = handle.join();
            }
            // `_audio_stream` drops cleanly right here, releasing WASAPI immediately.
        }
    }

    fn qr_response(&self) -> Result<QrDataResponse, String> {
        let payload = QrPairingPayload {
            ip: self.lan_ip.clone(),
            port: self.port,
            token: self.token.clone(),
            sr: SAMPLE_RATE,
            ch: self.channels,
        };
        let payload_json = serde_json::to_string(&payload)
            .map_err(|e| format!("Failed to serialize QR payload: {e}"))?;

        let code = QrCode::new(payload_json.as_bytes())
            .map_err(|e| format!("Failed to generate QR matrix: {e}"))?;

        let svg_markup = code
            .render::<svg::Color>()
            .min_dimensions(240, 240)
            .quiet_zone(true)
            .dark_color(svg::Color("#0B0E14"))
            .light_color(svg::Color("#ECEFF4"))
            .build();

        Ok(QrDataResponse {
            payload,
            payload_json,
            svg_markup,
        })
    }
}

fn generate_session_token() -> String {
    thread_rng()
        .sample_iter(&Alphanumeric)
        .take(12)
        .map(char::from)
        .collect()
}

struct ManagedState(Mutex<AppController>);

#[derive(Debug, Clone, Serialize)]
pub struct QrDataResponse {
    pub payload: QrPairingPayload,
    pub payload_json: String,
    pub svg_markup: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ReceiverStats {
    pub running: bool,
    pub streaming: bool,
    pub latency_ms: f32,
    pub jitter_ms: f32,
    pub packet_loss_pct: f32,
    pub buffer_fill_ms: f32,
    pub target_buffer_ms: u32,
    pub packets_received: u64,
    pub packets_lost: u64,
    pub packets_late: u64,
    pub underruns: u64,
    pub source_mode: String,
}

#[tauri::command]
fn get_qr_data(state: State<'_, ManagedState>) -> Result<QrDataResponse, String> {
    let ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.qr_response()
}

#[tauri::command]
fn regenerate_session_token(state: State<'_, ManagedState>) -> Result<QrDataResponse, String> {
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    let was_running = ctrl.active.is_some();
    ctrl.stop_internal();
    ctrl.token = generate_session_token();
    if let Ok(ip) = local_ip_address::local_ip() {
        ctrl.lan_ip = ip.to_string();
    }
    if was_running {
        start_locked(&mut ctrl)?;
    }
    ctrl.qr_response()
}

#[tauri::command]
fn list_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    list_output_devices()
}

fn start_locked(ctrl: &mut AppController) -> Result<(), String> {
    ctrl.stop_internal();

    let rb = HeapRb::<i16>::new(RING_BUFFER_CAPACITY_SAMPLES);
    let (prod, cons) = rb.split();
    let shared = Arc::new(SharedBridgeState::new(
        ctrl.target_buffer_ms,
        ctrl.volume,
        ctrl.muted,
        ctrl.channels,
    ));

    let (stream, _out_ch) = start_output_stream_resilient(
        ctrl.selected_device_id.as_deref(),
        cons,
        Arc::clone(&shared),
    )?;

    let udp_thread = spawn_udp_receiver(
        ctrl.port,
        ctrl.token.clone(),
        prod,
        Arc::clone(&shared),
    )?;

    ctrl.active = Some(ActiveSession {
        _audio_stream: stream,
        udp_thread: Some(udp_thread),
        shared,
    });
    Ok(())
}

#[tauri::command]
fn start_receiver(
    device_id: Option<String>,
    state: State<'_, ManagedState>,
) -> Result<(), String> {
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    if device_id.is_some() {
        ctrl.selected_device_id = device_id;
    }
    start_locked(&mut ctrl)
}

#[tauri::command]
fn stop_receiver(state: State<'_, ManagedState>) -> Result<(), String> {
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.stop_internal();
    Ok(())
}

#[tauri::command]
fn set_output_device(device_id: String, state: State<'_, ManagedState>) -> Result<(), String> {
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.selected_device_id = Some(device_id);
    if ctrl.active.is_some() {
        start_locked(&mut ctrl)?;
    }
    Ok(())
}

#[tauri::command]
fn set_channel_mode(channels: u8, state: State<'_, ManagedState>) -> Result<QrDataResponse, String> {
    if channels != 1 && channels != 2 {
        return Err("Channels must be 1 (Mono) or 2 (Stereo).".into());
    }
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.channels = channels;
    ctrl.qr_response()
}

#[tauri::command]
fn set_buffer_ms(buffer_ms: u32, state: State<'_, ManagedState>) -> Result<(), String> {
    let clamped = buffer_ms.clamp(5, 50);
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.target_buffer_ms = clamped;
    if let Some(active) = &ctrl.active {
        active
            .shared
            .target_buffer_ms
            .store(clamped, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn set_volume(volume: f32, state: State<'_, ManagedState>) -> Result<(), String> {
    let clamped = volume.clamp(0.0, 1.0);
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.volume = clamped;
    if let Some(active) = &ctrl.active {
        active.shared.set_volume(clamped);
    }
    Ok(())
}

#[tauri::command]
fn set_muted(muted: bool, state: State<'_, ManagedState>) -> Result<(), String> {
    let mut ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    ctrl.muted = muted;
    if let Some(active) = &ctrl.active {
        active.shared.muted.store(muted, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn get_stats(state: State<'_, ManagedState>) -> Result<ReceiverStats, String> {
    let ctrl = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    let Some(active) = &ctrl.active else {
        return Ok(ReceiverStats {
            running: false,
            streaming: false,
            latency_ms: 0.0,
            jitter_ms: 0.0,
            packet_loss_pct: 0.0,
            buffer_fill_ms: 0.0,
            target_buffer_ms: ctrl.target_buffer_ms,
            packets_received: 0,
            packets_lost: 0,
            packets_late: 0,
            underruns: 0,
            source_mode: "Idle".into(),
        });
    };

    let s = &active.shared;
    let rx = s.packets_received.load(Ordering::Relaxed);
    let lost = s.packets_lost.load(Ordering::Relaxed);
    let late = s.packets_late.load(Ordering::Relaxed);
    let underruns = s.underruns.load(Ordering::Relaxed);
    let jitter_ms = s.jitter_us.load(Ordering::Relaxed) as f32 / 1000.0;
    let fill_frames = s.buffer_fill_frames.load(Ordering::Relaxed) as f32;
    let buffer_fill_ms = (fill_frames / SAMPLE_RATE as f32) * 1000.0;

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let last_rx_ms = s.last_packet_epoch_ms.load(Ordering::Relaxed);
    let streaming = last_rx_ms > 0 && now_ms.saturating_sub(last_rx_ms) < 500;

    let total = rx + lost;
    let packet_loss_pct = if total > 0 {
        (lost as f32 / total as f32) * 100.0
    } else {
        0.0
    };

    // Total local pipeline latency = 5 ms capture packetization + ring buffer depth + ~3 ms WASAPI period.
    let latency_ms = if streaming {
        5.0 + buffer_fill_ms + 3.0
    } else {
        0.0
    };

    let source_mode = if !streaming {
        "Listening".into()
    } else if (s.active_source_flags.load(Ordering::Relaxed) & 0x01) == 1 {
        "Microphone".into()
    } else {
        "System Playback".into()
    };

    Ok(ReceiverStats {
        running: true,
        streaming,
        latency_ms,
        jitter_ms,
        packet_loss_pct,
        buffer_fill_ms,
        target_buffer_ms: ctrl.target_buffer_ms,
        packets_received: rx,
        packets_lost: lost,
        packets_late: late,
        underruns,
        source_mode,
    })
}

#[tauri::command]
async fn check_for_update() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(updater::check_latest_release)
        .await
        .map_err(|e| format!("Update check task failed: {e}"))?
}

#[tauri::command]
async fn download_and_install_update(
    download_url: String,
    sha256_url: Option<String>,
    app: AppHandle,
    state: State<'_, ManagedState>,
) -> Result<(), String> {
    if let Ok(mut ctrl) = state.0.lock() {
        ctrl.stop_internal();
    }

    tauri::async_runtime::spawn_blocking(move || {
        updater::download_and_launch_installer(&download_url, sha256_url.as_deref())
    })
    .await
    .map_err(|e| format!("Update installer task failed: {e}"))??;

    // Exit cleanly so the per-user NSIS installer can overwrite binaries without lock errors.
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ManagedState(Mutex::new(AppController::new())))
        .invoke_handler(tauri::generate_handler![
            get_qr_data,
            regenerate_session_token,
            list_devices,
            start_receiver,
            stop_receiver,
            set_output_device,
            set_channel_mode,
            set_buffer_ms,
            set_volume,
            set_muted,
            get_stats,
            check_for_update,
            download_and_install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running rustifyAudio");
}
