import { useState } from "react";
import {
  Check,
  Copy,
  Play,
  RefreshCw,
  Smartphone,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  LiveTelemetry,
  OutputDeviceOption,
  QrPairingPayload,
} from "../hooks/useReceiverSimulation";
import { WebRtcLiveState } from "../hooks/useLiveWebRtcReceiver";
import { GradientSlider } from "./GradientSlider";

interface ReceiverViewProps {
  qrMode: "web" | "udp";
  onQrModeChange: (mode: "web" | "udp") => void;
  webPairingUrl: string;
  lanIp: string;
  onLanIpChange: (ip: string) => void;
  port: number;
  onPortChange: (port: number) => void;
  channels: 1 | 2;
  onChannelsChange: (ch: 1 | 2) => void;
  devices: OutputDeviceOption[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  running: boolean;
  onToggleReceiver: () => void;
  bufferMs: number;
  onBufferMsChange: (ms: number) => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  muted: boolean;
  onToggleMute: () => void;
  qrSvg: string;
  payload: QrPairingPayload;
  payloadJson: string;
  telemetry: LiveTelemetry;
  liveWebRtc: WebRtcLiveState;
  onUnlockAudio: () => void;
  onRegenerateToken: () => void;
  simulatingPhone: boolean;
  onToggleSimulation: () => void;
  simSource: "System Playback" | "Microphone";
  onSimSourceChange: (src: "System Playback" | "Microphone") => void;
  simLossRatePct: number;
  onSimLossRateChange: (pct: number) => void;
  audibleTestTone: boolean;
  onToggleAudibleTone: () => void;
}

export function ReceiverView({
  qrMode,
  onQrModeChange,
  webPairingUrl,
  lanIp,
  onLanIpChange,
  port,
  onPortChange,
  channels,
  onChannelsChange,
  devices,
  selectedDeviceId,
  onSelectDevice,
  running,
  onToggleReceiver,
  bufferMs,
  onBufferMsChange,
  volume,
  onVolumeChange,
  muted,
  onToggleMute,
  qrSvg,
  payload,
  payloadJson,
  telemetry,
  liveWebRtc,
  onUnlockAudio,
  onRegenerateToken,
  simulatingPhone,
  onToggleSimulation,
  simSource,
  onSimSourceChange,
  audibleTestTone,
  onToggleAudibleTone,
}: ReceiverViewProps) {
  const [copiedPayload, setCopiedPayload] = useState(false);

  const isRealWebRtc = liveWebRtc.peerConnected;
  const isStreaming = isRealWebRtc || telemetry.streaming;

  const displayedLatency = isRealWebRtc ? liveWebRtc.latencyMs : telemetry.latencyMs;
  const displayedJitter = isRealWebRtc ? liveWebRtc.jitterMs : telemetry.jitterMs;
  const displayedLossPct = isRealWebRtc
    ? liveWebRtc.packetLossPct
    : telemetry.packetLossPct;

  const copyTarget = qrMode === "web" ? webPairingUrl : payloadJson;

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(copyTarget);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 1600);
    } catch {
      // Clipboard restricted
    }
  };

  const stateLabel = isRealWebRtc
    ? `Streaming · ${liveWebRtc.sourceLabel}`
    : telemetry.streaming
      ? `Simulated · ${telemetry.sourceMode}`
      : running
        ? "Listening"
        : "Stopped";

  const stateToneClass = isStreaming
    ? "text-[#4ADE80]"
    : running
      ? "text-[#FB923C]"
      : "text-[#71717A]";

  const bufferFillPct = isRealWebRtc
    ? liveWebRtc.audioLevelPct
    : Math.min(100, (telemetry.bufferFillMs / 50) * 100);

  return (
    <section
      id="receiver"
      className="w-full max-w-4xl mx-auto px-6 sm:px-8 py-12 space-y-6"
    >
      {/* Clean Header Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight text-[#FAFAFA]">
            Live Receiver
          </h2>
          <span aria-hidden="true" className="text-[#3F3F46]">
            ·
          </span>
          <span className={`text-xs font-mono tabular-nums ${stateToneClass}`}>
            {stateLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleReceiver}
          className={`h-10 px-5 inline-flex items-center justify-center gap-2.5 text-sm font-semibold rounded-xl transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
            running
              ? "bg-[#15151A] text-[#FAFAFA] border border-[#2E2E36] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#EF4444]/60 hover:text-[#FCA5A5]"
              : "bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] border border-[#FDBA74]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_20px_rgba(234,88,12,0.26)] hover:brightness-105"
          }`}
        >
          {running ? (
            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          )}
          <span>{running ? "Stop" : "Start"}</span>
        </button>
      </div>

      {isRealWebRtc && !liveWebRtc.audioUnlocked && (
        <div className="px-5 py-3.5 bg-[#16161C] border border-[#FB923C]/55 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#FAFAFA]">
            Phone connected — click to enable audio playback.
          </span>
          <button
            type="button"
            onClick={onUnlockAudio}
            className="h-9 px-4 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] cursor-pointer"
          >
            Enable Audio
          </button>
        </div>
      )}

      {/* Main Receiver Surface */}
      <div className="bg-[#111115] border border-[#23232B] rounded-2xl overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#22222A]">
          {/* Left Column: Clean QR Pairing */}
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-center">
            <div
              role="group"
              aria-label="QR pairing mode"
              className="w-full max-w-[232px] grid grid-cols-2 gap-1 p-1 mb-6 bg-[#0B0B0E] border border-[#25252E] rounded-xl"
            >
              <button
                type="button"
                onClick={() => onQrModeChange("web")}
                className={`h-8 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  qrMode === "web"
                    ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45"
                    : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                }`}
              >
                Web QR
              </button>
              <button
                type="button"
                onClick={() => onQrModeChange("udp")}
                className={`h-8 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  qrMode === "udp"
                    ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45"
                    : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                }`}
              >
                Android QR
              </button>
            </div>

            <div className="p-4 bg-[#FAFAFA] rounded-2xl shadow-[0_14px_36px_rgba(0,0,0,0.45)] ring-1 ring-white/15">
              {qrSvg ? (
                <div
                  className="w-52 h-52 [&>svg]:w-full [&>svg]:h-full"
                  aria-label="QR code for pairing phone with desktop receiver"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <div className="w-52 h-52 bg-[#18181B] rounded-lg" />
              )}
            </div>

            <div className="mt-5 flex items-center gap-2.5 text-xs font-mono tabular-nums text-[#A1A1AA]">
              <span>
                {qrMode === "web" ? payload.token : `${lanIp}:${port}`}
              </span>
              <span aria-hidden="true" className="text-[#3F3F46]">
                ·
              </span>
              <span>48 kHz</span>
              <button
                type="button"
                onClick={onRegenerateToken}
                title="Refresh code"
                aria-label="Refresh pairing code"
                className="p-1.5 rounded-lg bg-[#16161D] border border-[#272730] text-[#A1A1AA] hover:text-[#FB923C] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleCopyPayload}
                title="Copy pairing link"
                aria-label="Copy pairing payload"
                className="p-1.5 rounded-lg bg-[#16161D] border border-[#272730] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
              >
                {copiedPayload ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {qrMode === "udp" && (
              <div className="mt-4 w-full max-w-[232px] grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={lanIp}
                  onChange={(e) => onLanIpChange(e.target.value)}
                  aria-label="Desktop LAN IP"
                  className="col-span-2 h-9 px-3 bg-[#0B0B0E] border border-[#25252E] rounded-xl text-xs font-mono tabular-nums text-[#FAFAFA] focus:outline-none focus:border-[#F97316]"
                />
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isNaN(val)) onPortChange(val);
                  }}
                  aria-label="UDP Port"
                  className="h-9 px-2.5 bg-[#0B0B0E] border border-[#25252E] rounded-xl text-xs font-mono tabular-nums text-[#FAFAFA] focus:outline-none focus:border-[#F97316]"
                />
              </div>
            )}
          </div>

          {/* Right Column: Calm Minimalist Audio Controls */}
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-6">
              {/* Output Device */}
              <div className="space-y-2.5">
                <label
                  htmlFor="wasapi-device"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Output Device
                </label>
                <select
                  id="wasapi-device"
                  value={selectedDeviceId}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="w-full h-11 px-3.5 bg-[#0B0B0E] border border-[#2A2A33] rounded-xl text-sm text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] focus:outline-none focus:border-[#F97316] transition-colors cursor-pointer"
                >
                  {devices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {dev.name}
                      {dev.isDefault ? " (Default)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Channel Selector */}
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-[#A1A1AA]">
                  Channels
                </span>
                <div
                  role="group"
                  aria-label="Channel format"
                  className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0B0E] border border-[#25252E] rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() => onChannelsChange(2)}
                    className={`h-9 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      channels === 2
                        ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                    }`}
                  >
                    Stereo (2 ch)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChannelsChange(1)}
                    className={`h-9 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      channels === 1
                        ? "bg-[#1A1A22] text-[#FAFAFA] border border-[#FB923C]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#8E8E98] hover:text-[#FAFAFA] border border-transparent"
                    }`}
                  >
                    Mono (1 ch)
                  </button>
                </div>
              </div>

              {/* Jitter Buffer (40 ms default, big gradient bar) */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="jitter-buffer"
                    className="text-xs font-medium text-[#A1A1AA]"
                  >
                    Jitter Buffer
                  </label>
                  <span className="text-sm font-mono font-semibold tabular-nums text-[#FAFAFA]">
                    {bufferMs} ms
                  </span>
                </div>
                <GradientSlider
                  id="jitter-buffer"
                  min={5}
                  max={50}
                  value={bufferMs}
                  onChange={onBufferMsChange}
                  ariaLabel="Jitter buffer target in milliseconds"
                />
              </div>

              {/* Output Volume (50% default, big gradient bar) */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="master-volume"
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
                    onClick={onToggleMute}
                    aria-label={muted ? "Unmute output" : "Mute output"}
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
                      id="master-volume"
                      min={0}
                      max={100}
                      value={volume}
                      onChange={(val) => {
                        onVolumeChange(val);
                        if (muted && val > 0) onToggleMute();
                      }}
                      ariaLabel="Output volume percentage"
                      dimmed={muted}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quiet Test Stream Toggle */}
            {!isRealWebRtc && (
              <div className="pt-5 border-t border-[#22222A] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleSimulation}
                    className={`h-9 px-4 text-xs font-semibold rounded-xl border inline-flex items-center gap-2.5 transition-all whitespace-nowrap cursor-pointer ${
                      simulatingPhone
                        ? "bg-[#1A1614] border-[#FB923C]/60 text-[#FDBA74]"
                        : "bg-[#0B0B0E] border-[#2A2A33] text-[#FAFAFA] hover:border-[#FB923C]/50"
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>{simulatingPhone ? "Stop Test" : "Test Stream"}</span>
                  </button>

                  {simulatingPhone && (
                    <button
                      type="button"
                      onClick={() =>
                        onSimSourceChange(
                          simSource === "System Playback"
                            ? "Microphone"
                            : "System Playback"
                        )
                      }
                      className="h-9 px-3.5 text-xs font-medium rounded-xl bg-[#0B0B0E] border border-[#2A2A33] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      {simSource === "System Playback" ? "System" : "Mic"}
                    </button>
                  )}
                </div>

                {simulatingPhone && (
                  <button
                    type="button"
                    onClick={onToggleAudibleTone}
                    className={`h-9 px-3.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                      audibleTestTone
                        ? "bg-[#121D15] border-[#4ADE80]/45 text-[#4ADE80]"
                        : "bg-[#0B0B0E] border-[#2A2A33] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {audibleTestTone ? "Tone On" : "Test Tone"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#22222A] border-t border-[#22222A]">
          <div className="px-6 py-4">
            <div className="text-xs text-[#71717A]">Latency</div>
            <div className="mt-1 text-lg font-mono font-medium tabular-nums text-[#FAFAFA]">
              {isStreaming ? `${displayedLatency.toFixed(1)} ms` : "—"}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="text-xs text-[#71717A]">Jitter</div>
            <div className="mt-1 text-lg font-mono font-medium tabular-nums text-[#FAFAFA]">
              {isStreaming ? `${displayedJitter.toFixed(2)} ms` : "—"}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="text-xs text-[#71717A]">Loss</div>
            <div className="mt-1 text-lg font-mono font-medium tabular-nums text-[#FAFAFA]">
              {running ? `${displayedLossPct.toFixed(2)}%` : "—"}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="flex items-center justify-between text-xs text-[#71717A]">
              <span>{isRealWebRtc ? "Signal" : "Buffer"}</span>
              <span className="font-mono tabular-nums text-[#FAFAFA]">
                {isRealWebRtc
                  ? `${liveWebRtc.audioLevelPct}%`
                  : telemetry.streaming
                    ? `${telemetry.bufferFillMs.toFixed(1)} ms`
                    : "—"}
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full rounded-full bg-[#18181D] border border-[#27272E] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${isStreaming ? bufferFillPct : 0}%`,
                  background:
                    "linear-gradient(90deg, #EA580C 0%, #FB923C 65%, #FDBA74 100%)",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
