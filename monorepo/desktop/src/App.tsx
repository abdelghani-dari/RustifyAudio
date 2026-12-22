import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDownToLine,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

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

interface UpdateInfo {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  download_url: string | null;
  sha256_url: string | null;
}

interface GradientSliderProps {
  id: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (val: number) => void;
  ariaLabel: string;
  dimmed?: boolean;
}

function GradientSlider({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  ariaLabel,
  dimmed = false,
}: GradientSliderProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  return (
    <div className="relative flex items-center h-6">
      <div className="pointer-events-none absolute inset-x-0 h-3 rounded-full bg-[#18181D] border border-[#27272A] shadow-[inset_0_1px_2px_rgba(0,0,0,0.65)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width,opacity] duration-100 ${
            dimmed ? "opacity-35" : "opacity-100"
          }`}
          style={{
            width: `${pct}%`,
            background:
              "linear-gradient(90deg, #C2410C 0%, #EA580C 30%, #F97316 68%, #FDBA74 100%)",
            boxShadow: dimmed ? "none" : "0 0 14px rgba(249, 115, 22, 0.45)",
          }}
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rustify-slider relative z-10"
      />
    </div>
  );
}

export default function App() {
  const [qrData, setQrData] = useState<QrDataResponse | null>(null);
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>("");
  const [channels, setChannels] = useState<1 | 2>(2);
  const [bufferMs, setBufferMs] = useState<number>(40);
  const [volume, setVolume] = useState<number>(50);
  const [muted, setMuted] = useState<boolean>(false);
  const [stats, setStats] = useState<ReceiverStats>({
    running: false,
    streaming: false,
    latency_ms: 0,
    jitter_ms: 0,
    packet_loss_pct: 0,
    buffer_fill_ms: 0,
    target_buffer_ms: 40,
    packets_received: 0,
    packets_lost: 0,
    packets_late: 0,
    underruns: 0,
    source_mode: "Idle",
  });
  const [error, setError] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState<boolean>(false);
  const [updating, setUpdating] = useState<boolean>(false);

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
    const checkTimer = window.setTimeout(async () => {
      try {
        const info = await invoke<UpdateInfo>("check_for_update");
        if (info.has_update && info.download_url) {
          setUpdateInfo(info);
        }
      } catch {
        // Silent when offline or rate-limited
      }
    }, 2000);
    return () => window.clearTimeout(checkTimer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const next = await invoke<ReceiverStats>("get_stats");
        setStats(next);
      } catch {
        // Ignore transient poll errors while closing window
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
    if (muted && pct > 0) {
      setMuted(false);
      void invoke("set_muted", { muted: false });
    }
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

  const handleInstallUpdate = async () => {
    if (!updateInfo?.download_url || updating) return;
    setUpdating(true);
    setError(null);
    try {
      await invoke("download_and_install_update", {
        downloadUrl: updateInfo.download_url,
        sha256Url: updateInfo.sha256_url,
      });
    } catch (err) {
      setUpdating(false);
      setError(String(err));
    }
  };

  const statusText = stats.streaming
    ? `Streaming · ${stats.source_mode}`
    : stats.running
      ? "Listening"
      : "Idle";

  const statusColor = stats.streaming
    ? "text-[#4ADE80]"
    : stats.running
      ? "text-[#FB923C]"
      : "text-[#71717A]";

  const bufferFillPct = stats.streaming
    ? Math.min(100, (stats.buffer_fill_ms / 50) * 100)
    : 0;

  return (
    <main className="relative min-h-screen bg-[#09090B] text-[#FAFAFA] px-7 py-6 flex flex-col justify-between overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-24 h-56"
        style={{
          background:
            "radial-gradient(ellipse 60% 70% at 50% 0%, rgba(249, 115, 22, 0.11) 0%, transparent 72%)",
        }}
      />

      {/* Minimalist Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-6 pb-5 border-b border-[#1E1E24]">
        <div className="flex items-center gap-3 shrink-0">
          <svg className="w-8 h-8" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="deskLogoGrad" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDBA74" />
                <stop offset="50%" stopColor="#FB923C" />
                <stop offset="100%" stopColor="#EA580C" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill="#131318" stroke="#2A2A32" />
            <path d="M8 20C8 13.8 11.5 10.5 16 10.5C20.5 10.5 24 13.8 24 20" stroke="url(#deskLogoGrad)" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M11.8 20.4C11.8 16.6 13.6 14.5 16 14.5C18.4 14.5 20.2 16.6 20.2 20.4" stroke="url(#deskLogoGrad)" strokeOpacity="0.72" strokeWidth="2" strokeLinecap="round" />
            <rect x="14.7" y="18.6" width="2.6" height="5" rx="1.3" fill="url(#deskLogoGrad)" />
          </svg>
          <span className="text-[17px] font-semibold tracking-tight text-[#FAFAFA] whitespace-nowrap">
            rustifyAudio
          </span>
        </div>

        <span className={`text-xs font-mono tabular-nums whitespace-nowrap ${statusColor}`}>
          {statusText}
        </span>

        <button
          type="button"
          onClick={toggleReceiver}
          className={`h-10 px-5 inline-flex items-center justify-center gap-2.5 text-sm font-semibold rounded-xl transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
            stats.running
              ? "bg-[#15151A] text-[#FAFAFA] border border-[#2E2E36] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#EF4444]/60 hover:text-[#FCA5A5]"
              : "bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] border border-[#FDBA74]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_20px_rgba(234,88,12,0.28)] hover:brightness-105"
          }`}
        >
          {stats.running ? (
            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          )}
          <span>{stats.running ? "Stop" : "Start"}</span>
        </button>
      </header>

      {error && (
        <div className="relative z-10 mt-4 px-4 py-3 bg-[#181214] border border-[#EF4444]/40 rounded-xl text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Main 2-Column Stage */}
      <section className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-8 py-7 items-center flex-1">
        {/* Left: Clean QR Pairing Stage */}
        <div className="md:col-span-5 flex flex-col items-center justify-center">
          <div className="p-4 bg-[#FAFAFA] rounded-2xl shadow-[0_14px_40px_rgba(0,0,0,0.45)] ring-1 ring-white/15">
            {qrData ? (
              <div
                className="w-52 h-52 [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: qrData.svg_markup }}
              />
            ) : (
              <div className="w-52 h-52 bg-[#18181B] rounded-lg" />
            )}
          </div>

          {qrData && (
            <div className="mt-4 flex items-center gap-2.5 text-xs font-mono tabular-nums text-[#A1A1AA]">
              <span>
                {qrData.payload.ip}:{qrData.payload.port}
              </span>
              <span aria-hidden="true" className="text-[#3F3F46]">
                ·
              </span>
              <span>48 kHz</span>
              <button
                type="button"
                onClick={handleRegenerateToken}
                title="Refresh pairing code"
                aria-label="Refresh pairing code"
                className="ml-1 p-1.5 rounded-lg bg-[#141419] border border-[#27272E] text-[#A1A1AA] hover:text-[#FB923C] hover:border-[#F97316]/50 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right: Calm, Minimalist Audio Controls Panel */}
        <div className="md:col-span-7 bg-[#111115]/90 border border-[#23232B] rounded-2xl p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] space-y-6">
          {/* Output Device */}
          <div className="space-y-2.5">
            <label
              htmlFor="wasapi-select"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Output Device
            </label>
            <select
              id="wasapi-select"
              value={selectedDevice}
              onChange={(e) => handleDeviceChange(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#0B0B0E] border border-[#2A2A33] rounded-xl text-sm text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] focus:outline-none focus:border-[#F97316] transition-colors cursor-pointer"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.is_default ? " (Default)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Channel Format */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[#A1A1AA]">
              Channels
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0B0E] border border-[#25252E] rounded-xl">
              <button
                type="button"
                onClick={() => handleChannelChange(2)}
                className={`h-9 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  channels === 2
                    ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]"
                    : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                }`}
              >
                Stereo (2 ch)
              </button>
              <button
                type="button"
                onClick={() => handleChannelChange(1)}
                className={`h-9 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  channels === 1
                    ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]"
                    : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                }`}
              >
                Mono (1 ch)
              </button>
            </div>
          </div>

          {/* Jitter Buffer Slider (40 ms default) */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="jitter-slider"
                className="text-xs font-medium text-[#A1A1AA]"
              >
                Jitter Buffer
              </label>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#FAFAFA]">
                {bufferMs} ms
              </span>
            </div>
            <GradientSlider
              id="jitter-slider"
              min={5}
              max={50}
              value={bufferMs}
              onChange={handleBufferChange}
              ariaLabel="Jitter buffer target in milliseconds"
            />
          </div>

          {/* Output Volume Slider (50% default) */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="volume-slider"
                className="text-xs font-medium text-[#A1A1AA]"
              >
                Volume
              </label>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#FAFAFA]">
                {muted ? "Muted" : `${volume}%`}
              </span>
            </div>
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                className={`h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                  muted
                    ? "bg-[#1D1214] border-[#EF4444]/50 text-[#FCA5A5]"
                    : "bg-[#0B0B0E] border-[#2A2A33] text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-[#F97316]/60"
                }`}
              >
                {muted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <div className="flex-1">
                <GradientSlider
                  id="volume-slider"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={handleVolumeChange}
                  ariaLabel="Output volume percentage"
                  dimmed={muted}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Live Telemetry Strip */}
      <footer className="relative z-10 pt-5 border-t border-[#1E1E24] grid grid-cols-4 gap-6 items-end">
        <div>
          <div className="text-xs text-[#71717A]">Latency</div>
          <div className="mt-1 text-base font-mono font-medium tabular-nums text-[#FAFAFA]">
            {stats.streaming ? `${stats.latency_ms.toFixed(1)} ms` : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#71717A]">Jitter</div>
          <div className="mt-1 text-base font-mono font-medium tabular-nums text-[#FAFAFA]">
            {stats.streaming ? `${stats.jitter_ms.toFixed(2)} ms` : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#71717A]">Loss</div>
          <div className="mt-1 text-base font-mono font-medium tabular-nums text-[#FAFAFA]">
            {stats.running ? `${stats.packet_loss_pct.toFixed(2)}%` : "—"}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-xs text-[#71717A]">
            <span>Buffer</span>
            <span className="font-mono tabular-nums text-[#FAFAFA]">
              {stats.streaming ? `${stats.buffer_fill_ms.toFixed(1)} ms` : "—"}
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full rounded-full bg-[#16161C] border border-[#25252E] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${bufferFillPct}%`,
                background:
                  "linear-gradient(90deg, #EA580C 0%, #FB923C 65%, #FDBA74 100%)",
              }}
            />
          </div>
        </div>
      </footer>

      {/* Optional Floating In-App Update Button */}
      {updateInfo?.has_update && !updateDismissed && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-1.5 pl-4 pr-2 py-2 rounded-2xl bg-[#15151B]/95 backdrop-blur-md border border-[#FB923C]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_12px_32px_rgba(0,0,0,0.6)]">
          <button
            type="button"
            disabled={updating}
            onClick={() => void handleInstallUpdate()}
            className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#FAFAFA] hover:text-[#FDBA74] transition-colors cursor-pointer disabled:opacity-70 whitespace-nowrap"
          >
            {updating ? (
              <Loader2 className="w-4 h-4 text-[#FB923C] animate-spin shrink-0" />
            ) : (
              <ArrowDownToLine className="w-4 h-4 text-[#FB923C] shrink-0" />
            )}
            <span>
              {updating
                ? "Installing update..."
                : `Update to v${updateInfo.latest_version}`}
            </span>
          </button>
          {!updating && (
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Dismiss update notification"
              className="p-1.5 text-[#71717A] hover:text-[#FAFAFA] rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </main>
  );
}
