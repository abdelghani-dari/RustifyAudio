import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw, Volume2, VolumeX } from "lucide-react";

interface QrPairingPayload {
  ip: string;
  port: number;
  token: string;
  sr: number;
  ch: number;
}

interface QrDataResponse {
  payload: QrPairingPayload;
  payload_json: string;
  svg_markup: string;
}

interface AudioDeviceInfo {
  id: string;
  name: string;
  is_default: boolean;
}

interface ReceiverStats {
  running: boolean;
  streaming: boolean;
  latency_ms: number;
  jitter_ms: number;
  packet_loss_pct: number;
  buffer_fill_ms: number;
  target_buffer_ms: number;
  packets_received: number;
  packets_lost: number;
  packets_late: number;
  underruns: number;
  source_mode: string;
}

export default function App() {
  const [qrData, setQrData] = useState<QrDataResponse | null>(null);
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>("");
  const [channels, setChannels] = useState<1 | 2>(2);
  const [bufferMs, setBufferMs] = useState<number>(15);
  const [volume, setVolume] = useState<number>(85);
  const [muted, setMuted] = useState<boolean>(false);
  const [stats, setStats] = useState<ReceiverStats>({
    running: false,
    streaming: false,
    latency_ms: 0,
    jitter_ms: 0,
    packet_loss_pct: 0,
    buffer_fill_ms: 0,
    target_buffer_ms: 15,
    packets_received: 0,
    packets_lost: 0,
    packets_late: 0,
    underruns: 0,
    source_mode: "Idle",
  });
  const [error, setError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [qr, devList] = await Promise.all([
        invoke<QrDataResponse>("get_qr_data"),
        invoke<AudioDeviceInfo[]>("list_devices"),
      ]);
      setQrData(qr);
      setChannels(qr.payload.ch === 1 ? 1 : 2);
      setDevices(devList);
      if (devList.length > 0) {
        const def = devList.find((d) => d.is_default) ?? devList[0];
        setSelectedDevice(def.id);
      }
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const next = await invoke<ReceiverStats>("get_stats");
        setStats(next);
      } catch {
        // Ignore transient poll errors while closing window.
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  const toggleReceiver = async () => {
    setError(null);
    try {
      if (stats.running) {
        await invoke("stop_receiver");
      } else {
        await invoke("start_receiver", {
          deviceId: selectedDevice || null,
        });
      }
      const next = await invoke<ReceiverStats>("get_stats");
      setStats(next);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleDeviceChange = async (deviceId: string) => {
    setSelectedDevice(deviceId);
    setError(null);
    try {
      await invoke("set_output_device", { deviceId });
    } catch (err) {
      setError(String(err));
    }
  };

  const handleChannelChange = async (ch: 1 | 2) => {
    setChannels(ch);
    try {
      const updated = await invoke<QrDataResponse>("set_channel_mode", {
        channels: ch,
      });
      setQrData(updated);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleBufferChange = async (ms: number) => {
    setBufferMs(ms);
    try {
      await invoke("set_buffer_ms", { bufferMs: ms });
    } catch (err) {
      setError(String(err));
    }
  };

  const handleVolumeChange = async (pct: number) => {
    setVolume(pct);
    try {
      await invoke("set_volume", { volume: pct / 100 });
    } catch (err) {
      setError(String(err));
    }
  };

  const handleToggleMute = async () => {
    const next = !muted;
    setMuted(next);
    try {
      await invoke("set_muted", { muted: next });
    } catch (err) {
      setError(String(err));
    }
  };

  const handleRegenerateToken = async () => {
    setError(null);
    try {
      const updated = await invoke<QrDataResponse>("regenerate_session_token");
      setQrData(updated);
    } catch (err) {
      setError(String(err));
    }
  };

  const statusText = stats.streaming
    ? `Streaming · ${stats.source_mode}`
    : stats.running
      ? "Listening on UDP"
      : "Idle";

  return (
    <main className="min-h-screen bg-[#09090B] text-[#FAFAFA] px-8 py-7 flex flex-col justify-between">
      <header className="flex items-center justify-between gap-8 pb-6 border-b border-[#27272A]">
        <div className="flex items-center gap-2.5 shrink-0">
          <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="deskLogoGrad" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FB923C" />
                <stop offset="100%" stopColor="#EA580C" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="8" fill="#111114" stroke="#27272A" />
            <path d="M8 20C8 13.8 11.5 10.5 16 10.5C20.5 10.5 24 13.8 24 20" stroke="url(#deskLogoGrad)" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M11.8 20.4C11.8 16.6 13.6 14.5 16 14.5C18.4 14.5 20.2 16.6 20.2 20.4" stroke="url(#deskLogoGrad)" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
            <rect x="14.7" y="18.6" width="2.6" height="5" rx="1.3" fill="url(#deskLogoGrad)" />
          </svg>
          <span className="text-lg font-semibold tracking-tight text-[#FAFAFA] whitespace-nowrap">
            rustifyAudio
          </span>
        </div>
        <span className="text-sm text-[#A1A1AA] font-mono tabular-nums whitespace-nowrap">
          {statusText}
        </span>
        <button
          onClick={toggleReceiver}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            stats.running
              ? "bg-[#18181B] text-[#FAFAFA] border border-[#27272A] hover:border-[#3F3F46]"
              : "bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] font-semibold hover:opacity-95"
          }`}
        >
          {stats.running ? "Stop Receiver" : "Start Receiver"}
        </button>
      </header>

      {error && (
        <div className="mt-4 px-4 py-3 bg-[#18181B] border border-[#EF4444]/40 rounded-md text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-10 py-8 items-center">
        <div className="flex flex-col items-center">
          <div className="p-4 bg-[#FAFAFA] rounded-lg">
            {qrData ? (
              <div
                className="w-52 h-52 [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: qrData.svg_markup }}
              />
            ) : (
              <div className="w-52 h-52 bg-[#18181B]" />
            )}
          </div>
          {qrData && (
            <div className="mt-4 flex items-center gap-3 text-xs font-mono tabular-nums text-[#A1A1AA]">
              <span>
                {qrData.payload.ip}:{qrData.payload.port}
              </span>
              <span aria-hidden="true">·</span>
              <span>48 kHz</span>
              <span aria-hidden="true">·</span>
              <span>{channels === 2 ? "Stereo" : "Mono"}</span>
              <button
                onClick={handleRegenerateToken}
                title="Rotate session token"
                className="p-1.5 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <label className="block text-xs text-[#A1A1AA]">
              Output Device (WASAPI)
            </label>
            <select
              value={selectedDevice}
              onChange={(e) => handleDeviceChange(e.target.value)}
              className="w-full h-10 px-3 bg-[#111114] border border-[#27272A] rounded-md text-sm text-[#FAFAFA] focus:outline-none focus:border-[#F97316]"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.is_default ? " (Default)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-xs text-[#A1A1AA]">Channel Format</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#111114] border border-[#27272A] rounded-md">
              <button
                onClick={() => handleChannelChange(2)}
                className={`py-1.5 text-xs font-medium rounded transition-colors ${
                  channels === 2
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Stereo (2 ch)
              </button>
              <button
                onClick={() => handleChannelChange(1)}
                className={`py-1.5 text-xs font-medium rounded transition-colors ${
                  channels === 1
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Mono (1 ch)
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">Jitter Buffer Target</span>
              <span className="font-mono tabular-nums text-[#FAFAFA]">
                {bufferMs} ms
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={50}
              step={1}
              value={bufferMs}
              onChange={(e) => handleBufferChange(Number(e.target.value))}
              className="w-full accent-[#F97316]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">Output Volume</span>
              <span className="font-mono tabular-nums text-[#FAFAFA]">
                {muted ? "Muted" : `${volume}%`}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleToggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                className="p-2 bg-[#111114] border border-[#27272A] rounded-md text-[#FAFAFA] hover:border-[#F97316] transition-colors"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#EF4444]" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-full accent-[#F97316]"
              />
            </div>
          </div>
        </div>
      </section>

      <footer className="pt-5 border-t border-[#27272A] grid grid-cols-4 gap-6">
        <div>
          <div className="text-xs text-[#A1A1AA]">Latency</div>
          <div className="mt-1 text-base font-mono tabular-nums text-[#FAFAFA]">
            {stats.streaming ? `${stats.latency_ms.toFixed(1)} ms` : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#A1A1AA]">Jitter</div>
          <div className="mt-1 text-base font-mono tabular-nums text-[#FAFAFA]">
            {stats.streaming ? `${stats.jitter_ms.toFixed(2)} ms` : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#A1A1AA]">Packet Loss</div>
          <div className="mt-1 text-base font-mono tabular-nums text-[#FAFAFA]">
            {stats.running ? `${stats.packet_loss_pct.toFixed(2)}%` : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#A1A1AA]">Buffer Fill</div>
          <div className="mt-1 text-base font-mono tabular-nums text-[#FAFAFA]">
            {stats.streaming ? `${stats.buffer_fill_ms.toFixed(1)} ms` : "—"}
          </div>
        </div>
      </footer>
    </main>
  );
}
