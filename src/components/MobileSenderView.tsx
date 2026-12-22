import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Mic, MicOff, Radio, Square } from "lucide-react";
import { RustifyLogo } from "./RustifyLogo";

interface MobileSenderViewProps {
  initialToken: string;
  androidDownloadUrl: string;
  onExitMobile: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function MobileSenderView({
  initialToken,
  androidDownloadUrl,
  onExitMobile,
}: MobileSenderViewProps) {
  const [pairCode, setPairCode] = useState(initialToken);
  const [status, setStatus] = useState<
    "idle" | "connecting" | "waiting-pc" | "streaming" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [levelPct, setLevelPct] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopStreaming = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setLevelPct(0);
    setMicMuted(false);
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopStreaming();
    };
  }, [stopStreaming]);

  const toggleMicMute = () => {
    const next = !micMuted;
    setMicMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
  };

  const startStreaming = async () => {
    const cleanToken = pairCode.trim();
    if (!cleanToken) {
      setStatus("error");
      setErrorMsg("Enter desktop code");
      return;
    }

    stopStreaming();
    setErrorMsg(null);
    setStatus("connecting");

    let mediaStream: MediaStream;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 48000,
          channelCount: 2,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
    } catch {
      setStatus("error");
      setErrorMsg("Microphone permission required");
      return;
    }

    streamRef.current = mediaStream;

    try {
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(mediaStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!streamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const n = (data[i] - 128) / 128;
          sumSq += n * n;
        }
        setLevelPct(Math.min(100, Math.round(Math.sqrt(sumSq / data.length) * 280)));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Optional level meter
    }

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/signal`);
    wsRef.current = ws;

    const initiateOffer = async () => {
      if (pcRef.current) pcRef.current.close();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      mediaStream.getTracks().forEach((track) => pc.addTrack(track, mediaStream));

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ice", candidate: ev.candidate }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setStatus("streaming");
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected"
        ) {
          setStatus("waiting-pc");
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "source-update", source: "Phone Mic" }));
        ws.send(JSON.stringify({ type: "offer", sdp: offer }));
      }
    };

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", token: cleanToken, role: "sender" }));
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          peerPresent?: boolean;
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
        };

        if (msg.type === "joined") {
          if (msg.peerPresent) {
            await initiateOffer();
          } else {
            setStatus("waiting-pc");
          }
        } else if (msg.type === "peer-ready") {
          await initiateOffer();
        } else if (msg.type === "answer" && msg.sdp && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        } else if (msg.type === "ice" && msg.candidate && pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } else if (msg.type === "peer-disconnected") {
          setStatus("waiting-pc");
        }
      } catch {
        setStatus("error");
        setErrorMsg("Connection failed");
      }
    };

    ws.onerror = () => {
      setStatus("error");
      setErrorMsg("Network unavailable");
    };
  };

  const isActive =
    status === "streaming" || status === "connecting" || status === "waiting-pc";

  const statusTone =
    status === "streaming"
      ? "text-[#4ADE80]"
      : status === "error"
        ? "text-[#FCA5A5]"
        : status === "connecting" || status === "waiting-pc"
          ? "text-[#FB923C]"
          : "text-[#A1A1AA]";

  const statusText =
    status === "streaming"
      ? "Streaming · 48 kHz"
      : status === "connecting"
        ? "Connecting..."
        : status === "waiting-pc"
          ? "Waiting for PC..."
          : status === "error"
            ? errorMsg ?? "Error"
            : "Ready";

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Compact Back Bar */}
      <header className="h-14 px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            stopStreaming();
            onExitMobile();
          }}
          className="min-h-[44px] min-w-[44px] -ml-1 inline-flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <a
          href={androidDownloadUrl}
          download="rustifyAudio-android.apk"
          rel="noopener noreferrer"
          className="h-9 px-3.5 inline-flex items-center gap-2 rounded-xl bg-[#131318] border border-[#2A2A34] text-xs font-semibold text-[#FAFAFA] hover:border-[#FB923C]/60 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#FB923C]" />
          <span>Get APK</span>
        </a>
      </header>

      {/* Ultra-Minimalist Centered Mobile Stage */}
      <main className="flex-1 w-full max-w-sm mx-auto px-6 pb-8 pt-6 flex flex-col justify-between">
        {/* Top Brand Identity */}
        <div className="flex flex-col items-center text-center">
          <div className="p-1 rounded-2xl shadow-[0_12px_32px_rgba(234,88,12,0.2)]">
            <RustifyLogo size={60} />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
            rustifyAudio
          </h1>
          <span className={`mt-2 text-sm font-medium ${statusTone}`}>
            {statusText}
          </span>

          {/* Clean Gradient Input Signal Bar */}
          <div className="mt-8 w-full space-y-2">
            <div className="h-3 w-full rounded-full bg-[#18181D] border border-[#27272E] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${micMuted ? 0 : levelPct}%`,
                  background:
                    "linear-gradient(90deg, #C2410C 0%, #EA580C 35%, #F97316 70%, #FDBA74 100%)",
                }}
              />
            </div>
          </div>
        </div>

        {/* Thumb-Zone Controls */}
        <div className="space-y-3.5">
          <input
            id="mobile-pair-code"
            type="text"
            value={pairCode}
            disabled={isActive}
            onChange={(e) => setPairCode(e.target.value)}
            placeholder="Desktop code"
            aria-label="Desktop pairing code"
            className="w-full h-13 px-4 bg-[#111116] border border-[#2A2A34] rounded-2xl text-center text-sm font-mono tabular-nums tracking-wider text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-[#FB923C] disabled:opacity-55"
          />

          {isActive && (
            <button
              type="button"
              onClick={toggleMicMute}
              className={`w-full h-13 rounded-2xl border text-sm font-semibold inline-flex items-center justify-center gap-3 transition-all active:scale-[0.985] cursor-pointer ${
                micMuted
                  ? "bg-[#1D1214] border-[#EF4444]/55 text-[#FCA5A5]"
                  : "bg-[#131318] border-[#2C2C36] text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              }`}
            >
              {micMuted ? (
                <MicOff className="w-4 h-4 shrink-0" />
              ) : (
                <Mic className="w-4 h-4 shrink-0" />
              )}
              <span>{micMuted ? "Unmute" : "Mute"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isActive) {
                stopStreaming();
              } else {
                void startStreaming();
              }
            }}
            className={`w-full h-14 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-3 transition-all active:scale-[0.985] cursor-pointer ${
              isActive
                ? "bg-[#1B1215] border border-[#EF4444]/55 text-[#FCA5A5]"
                : "bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] border border-[#FDBA74]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_10px_28px_rgba(234,88,12,0.28)]"
            }`}
          >
            {isActive ? (
              <Square className="w-4 h-4 fill-current shrink-0" />
            ) : (
              <Radio className="w-4 h-4 shrink-0" />
            )}
            <span>{isActive ? "Stop" : "Start Stream"}</span>
          </button>
        </div>
      </main>
    </div>
  );
}
