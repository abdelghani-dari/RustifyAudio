use crate::protocol::{
    fnv1a_32, PacketHeader, SharedBridgeState, HEADER_SIZE, MAX_UDP_PACKET_BYTES,
};
use ringbuf::traits::Producer;
use ringbuf::HeapProd;
use std::io::ErrorKind;
use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Windows 11 Firewall Note:
/// Windows Defender Firewall blocks inbound UDP on private networks until allowed.
/// Run once in an elevated PowerShell prompt to open the listener port:
///   netsh advfirewall firewall add rule name="rustifyAudio UDP" dir=in action=allow protocol=UDP localport=48720

/// Maximum i16 samples decoded from a single non-fragmented UDP packet (1472 - 20 = 1452 bytes = 726 i16).
/// Doubled to 1452 to accommodate Mono -> Stereo zero-alloc upmixing on the stack.
const MAX_PCM_SCRATCH_SAMPLES: usize = 1452;

/// Spawns a dedicated, zero-allocation OS thread receiving raw PCM UDP datagrams
/// and pushing decoded i16 samples into the lock-free `ringbuf` producer.
pub fn spawn_udp_receiver(
    port: u16,
    session_token: String,
    mut prod: HeapProd<i16>,
    state: Arc<SharedBridgeState>,
) -> Result<JoinHandle<()>, String> {
    let bind_addr = SocketAddr::from(([0, 0, 0, 0], port));
    let socket = UdpSocket::bind(bind_addr).map_err(|e| {
        format!(
            "Failed to bind UDP port {port}: {e}. Verify no other app is using port {port} and Windows Firewall allows inbound UDP {port}."
        )
    })?;

    // Short read timeout allows graceful shutdown checks without busy-spinning.
    socket
        .set_read_timeout(Some(Duration::from_millis(50)))
        .map_err(|e| format!("Failed to set UDP read timeout: {e}"))?;

    let expected_token_hash = fnv1a_32(session_token.as_bytes());

    let handle = thread::Builder::new()
        .name("rustify-udp-rx".into())
        .spawn(move || {
            // Fixed stack-allocated buffers: zero heap allocations occur inside the receive loop.
            let mut raw_buf = [0u8; MAX_UDP_PACKET_BYTES + 64];
            let mut pcm_scratch = [0i16; MAX_PCM_SCRATCH_SAMPLES];
            let silence_frame = [0i16; 480];

            let mut expected_seq: Option<u32> = None;
            let mut prev_arrival: Option<Instant> = None;
            let mut prev_sender_ts: u32 = 0;
            let mut jitter_ewma_us: f64 = 0.0;

            while !state.stop_flag.load(Ordering::Acquire) {
                let n = match socket.recv(&mut raw_buf) {
                    Ok(bytes) => bytes,
                    Err(e)
                        if e.kind() == ErrorKind::WouldBlock
                            || e.kind() == ErrorKind::TimedOut =>
                    {
                        continue;
                    }
                    Err(e) => {
                        eprintln!("[rustifyAudio] UDP recv error: {e}");
                        continue;
                    }
                };

                let header = match PacketHeader::parse(&raw_buf[..n]) {
                    Some(h) => h,
                    None => continue,
                };

                // Constant-time rejection of stray LAN UDP traffic or expired session tokens.
                if header.token_hash != expected_token_hash {
                    continue;
                }

                let now = Instant::now();
                let epoch_ms = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                state
                    .last_packet_epoch_ms
                    .store(epoch_ms, Ordering::Relaxed);
                state
                    .active_source_flags
                    .store(header.flags, Ordering::Relaxed);

                // RFC 3550 inter-arrival jitter estimator (microseconds).
                if let Some(last_rx) = prev_arrival {
                    let arrival_delta_us = now.duration_since(last_rx).as_micros() as i64;
                    let sender_delta_us = header.timestamp_us.wrapping_sub(prev_sender_ts) as i64;
                    let transit_diff = (arrival_delta_us - sender_delta_us).abs() as f64;
                    jitter_ewma_us += (transit_diff - jitter_ewma_us) / 16.0;
                    state
                        .jitter_us
                        .store(jitter_ewma_us.clamp(0.0, 500_000.0) as u32, Ordering::Relaxed);
                }
                prev_arrival = Some(now);
                prev_sender_ts = header.timestamp_us;

                // Sequence tracking: drop late out-of-order packets immediately without blocking.
                if let Some(exp) = expected_seq {
                    let diff = header.seq.wrapping_sub(exp) as i32;
                    if diff < 0 {
                        state.packets_late.fetch_add(1, Ordering::Relaxed);
                        continue;
                    }
                    if diff > 0 {
                        let lost = diff as u64;
                        state.packets_lost.fetch_add(lost, Ordering::Relaxed);
                        // Conceal brief 1-2 packet Wi-Fi blips with short zero-padded frames
                        // so pacing stays aligned; larger gaps jump straight to fresh audio.
                        if lost <= 2 {
                            let out_ch = state.output_channels.load(Ordering::Relaxed).max(1) as usize;
                            let pad_len = (240 * out_ch).min(silence_frame.len());
                            for _ in 0..lost {
                                let _ = prod.push_slice(&silence_frame[..pad_len]);
                            }
                        }
                    }
                }
                expected_seq = Some(header.seq.wrapping_add(1));
                state.packets_received.fetch_add(1, Ordering::Relaxed);

                // Decode 16-bit little-endian PCM payload into stack scratch buffer, matching
                // the WASAPI output channel layout (1->2 upmix or 2->1 downmix) with zero allocs.
                let payload = &raw_buf[HEADER_SIZE..HEADER_SIZE + header.payload_len as usize];
                let out_ch = state.output_channels.load(Ordering::Relaxed).clamp(1, 2);
                let mut written = 0usize;

                match (header.channels, out_ch) {
                    (in_c, out_c) if in_c == out_c => {
                        for chunk in payload.chunks_exact(2) {
                            if written >= MAX_PCM_SCRATCH_SAMPLES {
                                break;
                            }
                            pcm_scratch[written] = i16::from_le_bytes([chunk[0], chunk[1]]);
                            written += 1;
                        }
                    }
                    (1, 2) => {
                        // Mono UDP stream -> Stereo WASAPI output (duplicate sample to L + R).
                        for chunk in payload.chunks_exact(2) {
                            if written + 2 > MAX_PCM_SCRATCH_SAMPLES {
                                break;
                            }
                            let s = i16::from_le_bytes([chunk[0], chunk[1]]);
                            pcm_scratch[written] = s;
                            pcm_scratch[written + 1] = s;
                            written += 2;
                        }
                    }
                    (2, 1) => {
                        // Stereo UDP stream -> Mono WASAPI output (average L + R safely in i32).
                        for frame in payload.chunks_exact(4) {
                            if written >= MAX_PCM_SCRATCH_SAMPLES {
                                break;
                            }
                            let l = i16::from_le_bytes([frame[0], frame[1]]) as i32;
                            let r = i16::from_le_bytes([frame[2], frame[3]]) as i32;
                            pcm_scratch[written] = ((l + r) >> 1) as i16;
                            written += 1;
                        }
                    }
                    _ => continue,
                }

                // Non-blocking push into SPSC ring buffer. If full, oldest samples are trimmed
                // by the consumer watermark so this producer never stalls the socket.
                let _ = prod.push_slice(&pcm_scratch[..written]);
            }
        })
        .map_err(|e| format!("Failed to spawn UDP receiver thread: {e}"))?;

    Ok(handle)
}
