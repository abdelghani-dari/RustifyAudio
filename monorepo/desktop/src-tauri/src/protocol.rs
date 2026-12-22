use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, Ordering};

/// Fixed 4-byte ASCII magic identifying rustifyAudio v1 UDP frames.
pub const PACKET_MAGIC: [u8; 4] = *b"RFA1";

/// Fixed binary header size in bytes:
/// [0..4]   magic        ([u8; 4])
/// [4..8]   token_hash   (u32 BE, FNV-1a 32-bit of session token)
/// [8..12]  seq          (u32 BE, monotonic packet counter)
/// [12..16] timestamp_us (u32 BE, sender monotonic clock in microseconds)
/// [16]     channels     (u8, 1 = Mono, 2 = Stereo)
/// [17]     flags        (u8, bit 0: 0 = System Playback, 1 = Microphone)
/// [18..20] payload_len  (u16 BE, PCM payload byte length)
pub const HEADER_SIZE: usize = 20;

/// Maximum UDP payload accepted without fragmentation on standard 1500-byte LAN MTU.
pub const MAX_UDP_PACKET_BYTES: usize = 1472;

/// Fixed 48 kHz sample rate for lowest native WASAPI / Android AudioTrack resampling overhead.
pub const SAMPLE_RATE: u32 = 48_000;

/// Default UDP listening port (open UDP inbound 48720 in Windows Defender Firewall).
pub const DEFAULT_UDP_PORT: u16 = 48720;

/// Constant-time FNV-1a 32-bit hash matching the Android Kotlin sender.
#[inline]
pub fn fnv1a_32(bytes: &[u8]) -> u32 {
    let mut hash: u32 = 0x811c_9dc5;
    for &b in bytes {
        hash ^= b as u32;
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash
}

/// Decoded zero-copy view of an incoming UDP packet header.
#[derive(Debug, Clone, Copy)]
pub struct PacketHeader {
    pub token_hash: u32,
    pub seq: u32,
    pub timestamp_us: u32,
    pub channels: u8,
    pub flags: u8,
    pub payload_len: u16,
}

impl PacketHeader {
    /// Parses the 20-byte big-endian header from a raw UDP datagram without allocating.
    #[inline]
    pub fn parse(buf: &[u8]) -> Option<Self> {
        if buf.len() < HEADER_SIZE {
            return None;
        }
        if buf[0..4] != PACKET_MAGIC {
            return None;
        }
        let token_hash = u32::from_be_bytes([buf[4], buf[5], buf[6], buf[7]]);
        let seq = u32::from_be_bytes([buf[8], buf[9], buf[10], buf[11]]);
        let timestamp_us = u32::from_be_bytes([buf[12], buf[13], buf[14], buf[15]]);
        let channels = buf[16];
        let flags = buf[17];
        let payload_len = u16::from_be_bytes([buf[18], buf[19]]);

        if (channels != 1 && channels != 2)
            || payload_len == 0
            || (payload_len as usize) % (2 * channels as usize) != 0
            || HEADER_SIZE + (payload_len as usize) > buf.len()
        {
            return None;
        }

        Some(Self {
            token_hash,
            seq,
            timestamp_us,
            channels,
            flags,
            payload_len,
        })
    }
}

/// Pairing JSON encoded directly into the QR code.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QrPairingPayload {
    pub ip: String,
    pub port: u16,
    pub token: String,
    pub sr: u32,
    pub ch: u8,
}

/// Lock-free runtime configuration & telemetry shared between UDP thread, WASAPI callback, and UI.
pub struct SharedBridgeState {
    pub stop_flag: AtomicBool,
    pub target_buffer_ms: AtomicU32,
    pub volume_bits: AtomicU32,
    pub muted: AtomicBool,
    pub output_channels: AtomicU8,
    pub active_source_flags: AtomicU8,
    pub packets_received: AtomicU64,
    pub packets_lost: AtomicU64,
    pub packets_late: AtomicU64,
    pub underruns: AtomicU64,
    pub jitter_us: AtomicU32,
    pub buffer_fill_frames: AtomicU32,
    pub last_packet_epoch_ms: AtomicU64,
}

impl SharedBridgeState {
    pub fn new(target_buffer_ms: u32, volume: f32, muted: bool, output_channels: u8) -> Self {
        Self {
            stop_flag: AtomicBool::new(false),
            target_buffer_ms: AtomicU32::new(target_buffer_ms.clamp(5, 50)),
            volume_bits: AtomicU32::new(volume.clamp(0.0, 1.0).to_bits()),
            muted: AtomicBool::new(muted),
            output_channels: AtomicU8::new(output_channels),
            active_source_flags: AtomicU8::new(0),
            packets_received: AtomicU64::new(0),
            packets_lost: AtomicU64::new(0),
            packets_late: AtomicU64::new(0),
            underruns: AtomicU64::new(0),
            jitter_us: AtomicU32::new(0),
            buffer_fill_frames: AtomicU32::new(0),
            last_packet_epoch_ms: AtomicU64::new(0),
        }
    }

    #[inline]
    pub fn set_volume(&self, v: f32) {
        self.volume_bits
            .store(v.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
    }

    #[inline]
    pub fn volume(&self) -> f32 {
        f32::from_bits(self.volume_bits.load(Ordering::Relaxed))
    }

    pub fn reset_counters(&self) {
        self.packets_received.store(0, Ordering::Relaxed);
        self.packets_lost.store(0, Ordering::Relaxed);
        self.packets_late.store(0, Ordering::Relaxed);
        self.underruns.store(0, Ordering::Relaxed);
        self.jitter_us.store(0, Ordering::Relaxed);
        self.buffer_fill_frames.store(0, Ordering::Relaxed);
        self.last_packet_epoch_ms.store(0, Ordering::Relaxed);
    }
}
