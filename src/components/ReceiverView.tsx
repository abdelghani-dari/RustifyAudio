import { useState } from "react";
import {
  Check,
  Copy,
  RefreshCw,
  Volume2,
  VolumeX,
  Smartphone,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  fnv1a32Hex,
  LiveTelemetry,
  OutputDeviceOption,
  QrPairingPayload,
} from "../hooks/useReceiverSimulation";
import { WebRtcLiveState } from "../hooks/useLiveWebRtcReceiver";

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
  simLossRatePct,
  onSimLossRateChange,
  audibleTestTone,
  onToggleAudibleTone,
}: ReceiverViewProps) {
  const [showRawPayload, setShowRawPayload] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const isRealWebRtc = liveWebRtc.peerConnected;
  const isStreaming = isRealWebRtc || telemetry.streaming;

  const displayedLatency = isRealWebRtc ? liveWebRtc.latencyMs : telemetry.latencyMs;
  const displayedJitter = isRealWebRtc ? liveWebRtc.jitterMs : telemetry.jitterMs;
  const displayedLossPct = isRealWebRtc
    ? liveWebRtc.packetLossPct
    : telemetry.packetLossPct;
  const displayedLost = isRealWebRtc ? liveWebRtc.packetsLost : telemetry.packetsLost;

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
    ? `Live Connected · ${liveWebRtc.sourceLabel}`
    : telemetry.streaming
      ? `Simulated Stream · ${telemetry.sourceMode}`
      : running
        ? liveWebRtc.signalingConnected
          ? "Ready · Waiting for Phone Scan"
          : "Listening Locally"
        : "Receiver Stopped";

  const stateToneClass = isStreaming
    ? "text-[#22C55E]"
    : running
      ? "text-[#FB923C]"
      : "text-[#71717A]";

  const lossToneClass =
    displayedLossPct >= 2
      ? "text-[#EF4444]"
      : displayedLossPct >= 0.5
        ? "text-[#F59E0B]"
        : "text-[#FAFAFA]";

  const latencyToneClass =
    isStreaming && displayedLatency > 35 ? "text-[#F59E0B]" : "text-[#FAFAFA]";

  const bufferFrames = Math.round((48000 * bufferMs) / 1000);
  const bufferFillPct = isRealWebRtc
    ? liveWebRtc.audioLevelPct
    : Math.min(100, (telemetry.bufferFillMs / 50) * 100);
  const targetMarkerPct = Math.min(100, (bufferMs / 50) * 100);

  return (
    <section id="receiver" className="max-w-5xl mx-auto px-6 sm:px-8 py-16 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#FAFAFA]">
            Live Desktop Receiver
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Scan the Instant Web Bridge QR with your phone camera to stream live audio right now, or switch to Native UDP for the compiled Android APK.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleReceiver}
          className={`h-9 px-4 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            running
              ? "bg-[#18181B] text-[#FAFAFA] border border-[#27272A] hover:border-[#EF4444]/60 hover:text-[#FCA5A5]"
              : "bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] hover:brightness-110"
          }`}
        >
          {running ? "Stop Receiver" : "Start Receiver"}
        </button>
      </div>

      {isRealWebRtc && !liveWebRtc.audioUnlocked && (
        <div className="px-5 py-3.5 bg-[#18181B] border border-[#F97316]/60 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#FAFAFA]">
            Your phone is streaming audio. Click to allow browser audio playback on this PC.
          </span>
          <button
            type="button"
            onClick={onUnlockAudio}
            className="h-8 px-3.5 text-xs font-semibold rounded-md bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] cursor-pointer"
          >
            Enable Audio Output
          </button>
        </div>
      )}

      {/* Single-Elevation Flat Desktop Receiver Surface */}
      <div className="bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden">
        {/* Console Status Strip */}
        <div className="px-6 sm:px-8 py-4 border-b border-[#27272A] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm">
            <span className={`font-medium ${stateToneClass}`}>{stateLabel}</span>
            <span aria-hidden="true" className="text-[#3F3F46]">
              ·
            </span>
            <span className="font-mono tabular-nums text-xs text-[#A1A1AA]">
              48 kHz / {channels === 2 ? "Stereo" : "Mono"}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#71717A]">
            <span>Code {payload.token}</span>
            <span aria-hidden="true" className="text-[#3F3F46]">
              ·
            </span>
            <span>{isRealWebRtc ? "WebRTC Live" : `UDP ${payload.port}`}</span>
          </div>
        </div>

        {/* Main 2-Column Split: QR Pairing | Audio & Buffer Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#27272A]">
          {/* Left Column: Dual-Mode QR Pairing */}
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-center">
            <div
              role="group"
              aria-label="QR pairing mode"
              className="w-full max-w-xs grid grid-cols-2 gap-1 p-1 mb-5 bg-[#09090B] border border-[#27272A] rounded-md"
            >
              <button
                type="button"
                onClick={() => onQrModeChange("web")}
                className={`h-8 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  qrMode === "web"
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#71717A] hover:text-[#FAFAFA]"
                }`}
              >
                Instant Web QR
              </button>
              <button
                type="button"
                onClick={() => onQrModeChange("udp")}
                className={`h-8 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  qrMode === "udp"
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#71717A] hover:text-[#FAFAFA]"
                }`}
              >
                Native UDP QR
              </button>
            </div>

            <div className="p-4 bg-[#FAFAFA] rounded-lg">
              {qrSvg ? (
                <div
                  className="w-52 h-52 [&>svg]:w-full [&>svg]:h-full"
                  aria-label="QR code for pairing phone with desktop receiver"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <div className="w-52 h-52 bg-[#18181B]" />
              )}
            </div>

            <div className="mt-5 text-center space-y-1">
              <p className="text-sm font-medium text-[#FAFAFA]">
                {qrMode === "web"
                  ? "Scan with your phone camera"
                  : "Scan with rustifyAudio Android APK"}
              </p>
              <p className="text-xs text-[#A1A1AA]">
                {qrMode === "web"
                  ? "Opens Mobile Sender directly and connects live."
                  : "Starts raw 48 kHz UDP PCM over local Wi-Fi."}
              </p>
            </div>

            {/* Session Details & Optional LAN Override */}
            <div className="mt-5 w-full max-w-xs space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#A1A1AA]">
                <span>{qrMode === "web" ? "Pair Code" : "Token Hash"}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#FAFAFA]">
                    {qrMode === "web" ? payload.token : fnv1a32Hex(payload.token)}
                  </span>
                  <button
                    type="button"
                    onClick={onRegenerateToken}
                    title="Generate fresh pairing token"
                    className="p-1 text-[#A1A1AA] hover:text-[#FB923C] rounded focus-visible:outline-2 focus-visible:outline-[#F97316] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {qrMode === "udp" && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="col-span-2 block">
                    <span className="block text-[11px] text-[#71717A] mb-1">
                      Desktop LAN IP
                    </span>
                    <input
                      type="text"
                      value={lanIp}
                      onChange={(e) => onLanIpChange(e.target.value)}
                      aria-label="Desktop LAN IP address"
                      className="w-full h-9 px-2.5 bg-[#09090B] border border-[#27272A] rounded-md text-xs font-mono tabular-nums text-[#FAFAFA] focus:outline-none focus:border-[#F97316]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-[#71717A] mb-1">
                      UDP Port
                    </span>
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
                      className="w-full h-9 px-2.5 bg-[#09090B] border border-[#27272A] rounded-md text-xs font-mono tabular-nums text-[#FAFAFA] focus:outline-none focus:border-[#F97316]"
                    />
                  </label>
                </div>
              )}

              <div className="pt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowRawPayload((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#71717A] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
                >
                  {showRawPayload ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {showRawPayload
                      ? "Hide payload"
                      : qrMode === "web"
                        ? "Inspect pairing link"
                        : "Inspect QR JSON"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="inline-flex items-center gap-1.5 text-xs text-[#71717A] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
                >
                  {copiedPayload ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                      <span className="text-[#22C55E]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{qrMode === "web" ? "Copy Link" : "Copy JSON"}</span>
                    </>
                  )}
                </button>
              </div>

              {showRawPayload && (
                <pre className="p-3 bg-[#09090B] border border-[#27272A] rounded-md text-[11px] font-mono text-[#D4D4D8] overflow-x-auto leading-relaxed">
                  {copyTarget}
                </pre>
              )}
            </div>
          </div>

          {/* Right Column: WASAPI Output, Buffer & Volume Controls */}
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-6">
              {/* Output Device Selector */}
              <div className="space-y-2">
                <label
                  htmlFor="wasapi-device"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Output Device (WASAPI)
                </label>
                <select
                  id="wasapi-device"
                  value={selectedDeviceId}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="w-full h-10 px-3 bg-[#09090B] border border-[#27272A] rounded-md text-sm text-[#FAFAFA] focus:outline-none focus:border-[#F97316] transition-colors"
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
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#A1A1AA]">Channel Mode</span>
                  <span className="font-mono tabular-nums text-[#71717A]">
                    {channels === 2 ? "1.536 Mbps" : "768 kbps"} raw PCM
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Channel format"
                  className="grid grid-cols-2 gap-1 p-1 bg-[#09090B] border border-[#27272A] rounded-md"
                >
                  <button
                    type="button"
                    onClick={() => onChannelsChange(2)}
                    className={`h-9 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      channels === 2
                        ? "bg-[#18181B] text-[#FAFAFA]"
                        : "text-[#71717A] hover:text-[#FAFAFA]"
                    }`}
                  >
                    Stereo (2 ch)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChannelsChange(1)}
                    className={`h-9 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      channels === 1
                        ? "bg-[#18181B] text-[#FAFAFA]"
                        : "text-[#71717A] hover:text-[#FAFAFA]"
                    }`}
                  >
                    Mono (1 ch)
                  </button>
                </div>
              </div>

              {/* Target Jitter Buffer Slider */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="jitter-buffer" className="font-medium text-[#A1A1AA]">
                    Latency / Jitter Buffer
                  </label>
                  <span className="font-mono tabular-nums text-[#FAFAFA]">
                    {bufferMs} ms{" "}
                    <span className="text-[#71717A]">({bufferFrames} frames)</span>
                  </span>
                </div>
                <input
                  id="jitter-buffer"
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={bufferMs}
                  onChange={(e) => onBufferMsChange(Number(e.target.value))}
                  className="w-full audio-slider"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#71717A]">
                  <span>5 ms</span>
                  <span>15 ms default</span>
                  <span>50 ms</span>
                </div>
              </div>

              {/* Output Volume & Mute Toggle */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="master-volume" className="font-medium text-[#A1A1AA]">
                    Output Volume
                  </label>
                  <span className="font-mono tabular-nums text-[#FAFAFA]">
                    {muted ? "Muted" : `${volume}%`}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={muted ? "Unmute output" : "Mute output"}
                    className={`h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-md border transition-colors ${
                      muted
                        ? "bg-[#18181B] border-[#EF4444]/50 text-[#EF4444]"
                        : "bg-[#09090B] border-[#27272A] text-[#FAFAFA] hover:border-[#F97316]"
                    }`}
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    id="master-volume"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="w-full audio-slider"
                  />
                </div>
              </div>
            </div>

            {/* Optional Single-Tab Stream Simulator (Hidden While Real Phone Is Connected) */}
            {!isRealWebRtc && (
              <div className="pt-6 border-t border-[#27272A] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[#FAFAFA]">
                      Single-Tab Stream Test
                    </div>
                    <div className="text-xs text-[#71717A] mt-0.5">
                      No phone handy? Simulate packet arrival and ring-buffer recovery locally.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleSimulation}
                    className={`h-9 px-3.5 text-xs font-medium rounded-md border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      simulatingPhone
                        ? "bg-[#18181B] border-[#F97316]/70 text-[#FB923C]"
                        : "bg-[#09090B] border-[#27272A] text-[#FAFAFA] hover:border-[#F97316]"
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>
                      {simulatingPhone ? "Stop Local Sim" : "Simulate Stream"}
                    </span>
                  </button>
                </div>

                {simulatingPhone && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <span className="block text-[11px] text-[#71717A] mb-1.5">
                        Android Capture
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#09090B] border border-[#27272A] rounded">
                        <button
                          type="button"
                          onClick={() => onSimSourceChange("System Playback")}
                          className={`py-1.5 text-[11px] font-medium rounded transition-colors ${
                            simSource === "System Playback"
                              ? "bg-[#18181B] text-[#FAFAFA]"
                              : "text-[#71717A] hover:text-[#FAFAFA]"
                          }`}
                        >
                          System
                        </button>
                        <button
                          type="button"
                          onClick={() => onSimSourceChange("Microphone")}
                          className={`py-1.5 text-[11px] font-medium rounded transition-colors ${
                            simSource === "Microphone"
                              ? "bg-[#18181B] text-[#FAFAFA]"
                              : "text-[#71717A] hover:text-[#FAFAFA]"
                          }`}
                        >
                          Mic
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="text-[#71717A]">Wi-Fi Loss</span>
                        <span className="font-mono tabular-nums text-[#FAFAFA]">
                          {simLossRatePct.toFixed(1)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.1}
                        value={simLossRatePct}
                        onChange={(e) => onSimLossRateChange(Number(e.target.value))}
                        aria-label="Simulated Wi-Fi packet loss percentage"
                        className="w-full audio-slider mt-1.5"
                      />
                    </div>

                    <div>
                      <span className="block text-[11px] text-[#71717A] mb-1.5">
                        Audio Monitor
                      </span>
                      <button
                        type="button"
                        onClick={onToggleAudibleTone}
                        className={`w-full h-8 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                          audibleTestTone
                            ? "bg-[#18181B] border-[#22C55E]/50 text-[#22C55E]"
                            : "bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]"
                        }`}
                      >
                        {audibleTestTone ? "Test Tone: On" : "Play Test Tone"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Live Telemetry Readout Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#27272A] border-t border-[#27272A]">
          <div className="px-6 py-5">
            <div className="text-xs text-[#71717A]">Latency</div>
            <div className={`mt-1.5 text-2xl font-mono font-medium tabular-nums ${latencyToneClass}`}>
              {isStreaming ? `${displayedLatency.toFixed(1)} ms` : "—"}
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="text-xs text-[#71717A]">Jitter</div>
            <div className="mt-1.5 text-2xl font-mono font-medium tabular-nums text-[#FAFAFA]">
              {isStreaming ? `${displayedJitter.toFixed(2)} ms` : "—"}
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="text-xs text-[#71717A]">Packet Loss</div>
            <div className={`mt-1.5 text-2xl font-mono font-medium tabular-nums ${lossToneClass}`}>
              {running ? `${displayedLossPct.toFixed(2)}%` : "—"}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#71717A]">
              {displayedLost.toLocaleString()} lost
              {!isRealWebRtc ? ` · ${telemetry.packetsLate.toLocaleString()} late` : ""}
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="flex items-center justify-between text-xs text-[#71717A]">
              <span>{isRealWebRtc ? "Live Signal" : "Ring Buffer"}</span>
              {!isRealWebRtc && (
                <span className="font-mono tabular-nums">
                  {telemetry.underruns} underruns
                </span>
              )}
            </div>
            <div className="mt-1.5 text-2xl font-mono font-medium tabular-nums text-[#FAFAFA]">
              {isRealWebRtc
                ? `${liveWebRtc.audioLevelPct}%`
                : telemetry.streaming
                  ? `${telemetry.bufferFillMs.toFixed(1)} ms`
                  : "—"}
            </div>
            <div className="mt-2.5 relative h-1.5 w-full bg-[#09090B] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FB923C] to-[#EA580C] transition-all duration-150"
                style={{ width: `${isStreaming ? bufferFillPct : 0}%` }}
              />
              {!isRealWebRtc && (
                <div
                  title={`Target watermark: ${bufferMs} ms`}
                  className="absolute top-0 bottom-0 w-0.5 bg-[#FAFAFA]"
                  style={{ left: `${targetMarkerPct}%` }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
