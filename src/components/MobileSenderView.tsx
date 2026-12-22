import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Mic, MicOff, Radio, Smartphone } from "lucide-react";
import { RustifyLogo } from "./RustifyLogo";
import { PWAInstallButton } from "./PWAInstallButton";

interface MobileSenderViewProps {
  initialToken: string;
  onExitMobile: () => void;
  onOpenAndroidDownload: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function MobileSenderView({
  initialToken,
  onExitMobile,
  onOpenAndroidDownload,
}: MobileSenderViewProps) {
  const [pairCode, setPairCode] = useState(initialToken);
  const [status, setStatus] = useState<
    "idle" | "connecting" | "waiting-pc" | "streaming" | "error"
  >("idle");
  const [statusNote, setStatusNote] = useState(
    initialToken
      ? "Desktop QR detected. Tap Start Streaming to send live audio."
      : "Enter the pairing token shown on your PC or scan its QR code."
  );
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
    setStatusNote("Stream stopped. Tap Start Streaming anytime to reconnect.");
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
      setStatusNote("Please enter the pairing code from your PC screen.");
      return;
    }

    stopStreaming();
    setStatus("connecting");
    setStatusNote("Requesting low-latency microphone capture...");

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
      setStatusNote(
        "Microphone permission was denied. Allow microphone access in your browser and try again."
      );
      return;
    }

    streamRef.current = mediaStream;

    // Live RMS audio level meter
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
      // Optional meter
    }

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/signal`);
    wsRef.current = ws;

    const initiateOffer = async () => {
      if (pcRef.current) {
        pcRef.current.close();
      }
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
          setStatusNote("Streaming live 48 kHz audio directly to your Windows PC.");
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected"
        ) {
          setStatus("waiting-pc");
          setStatusNote("Connection interrupted. Waiting for desktop receiver...");
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "source-update", source: "Phone Mic (WebRTC)" }));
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
            setStatusNote("Desktop found. Establishing direct WebRTC audio link...");
            await initiateOffer();
          } else {
            setStatus("waiting-pc");
            setStatusNote(
              "Waiting for your PC receiver to come online with this pairing code..."
            );
          }
        } else if (msg.type === "peer-ready") {
          setStatusNote("Desktop receiver ready. Connecting audio...");
          await initiateOffer();
        } else if (msg.type === "answer" && msg.sdp && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        } else if (msg.type === "ice" && msg.candidate && pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } else if (msg.type === "peer-disconnected") {
          setStatus("waiting-pc");
          setStatusNote("Desktop receiver paused. Waiting to reconnect...");
        }
      } catch {
        setStatus("error");
        setStatusNote("Could not complete WebRTC handshake. Tap Start to retry.");
      }
    };

    ws.onerror = () => {
      setStatus("error");
      setStatusNote("Signaling connection failed. Check your Wi-Fi connection.");
    };
  };

  const isStreamingOrActive =
    status === "streaming" || status === "connecting" || status === "waiting-pc";

  const statusTone =
    status === "streaming"
      ? "text-[#22C55E]"
      : status === "error"
        ? "text-[#EF4444]"
        : status === "connecting" || status === "waiting-pc"
          ? "text-[#FB923C]"
          : "text-[#A1A1AA]";

  const statusHeadline =
    status === "streaming"
      ? "Streaming Live"
      : status === "connecting"
        ? "Connecting..."
        : status === "waiting-pc"
          ? "Waiting for PC"
          : status === "error"
            ? "Connection Error"
            : "Ready to Stream";

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Compact Mobile Top App Bar (<= 15% viewport height) */}
      <header className="sticky top-0 z-30 h-14 px-4 bg-[#09090B]/95 backdrop-blur-md border-b border-[#1F1F23] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            stopStreaming();
            onExitMobile();
          }}
          className="min-h-[44px] min-w-[44px] -ml-2 inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
          aria-label="Back to desktop home"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <RustifyLogo size={22} />
          <span className="font-display text-sm font-semibold truncate">
            Mobile Sender
          </span>
        </div>

        <PWAInstallButton label="Install" variant="subtle" />
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-md w-full mx-auto px-5 py-6 flex flex-col justify-between gap-6">
        <div className="space-y-6">
          {/* Status Summary */}
          <div className="p-5 bg-[#111114] border border-[#27272A] rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <span className={`text-sm font-semibold ${statusTone}`}>
                {statusHeadline}
              </span>
              <span className="font-mono text-xs tabular-nums text-[#71717A]">
                48 kHz WebRTC
              </span>
            </div>

            <p className="text-sm text-[#A1A1AA] leading-relaxed">{statusNote}</p>

            {/* Live Input Signal Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs text-[#71717A]">
                <span>Input Level</span>
                <span className="font-mono tabular-nums text-[#FAFAFA]">
                  {micMuted ? "Muted" : `${levelPct}%`}
                </span>
              </div>
              <div className="h-2 w-full bg-[#09090B] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#FB923C] to-[#EA580C] transition-all duration-75"
                  style={{ width: `${micMuted ? 0 : levelPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Pairing Code Input */}
          <div className="space-y-2">
            <label
              htmlFor="mobile-pair-code"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Desktop Pairing Token
            </label>
            <input
              id="mobile-pair-code"
              type="text"
              value={pairCode}
              disabled={isStreamingOrActive}
              onChange={(e) => setPairCode(e.target.value)}
              placeholder="Paste token from PC"
              className="w-full h-12 px-4 bg-[#111114] border border-[#27272A] rounded-xl text-sm font-mono tabular-nums text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-[#F97316] disabled:opacity-60"
            />
          </div>

          {/* Honest Android System Audio Note */}
          <div className="p-4 bg-[#111114] border border-[#27272A] rounded-2xl flex items-start gap-3">
            <Smartphone className="w-4 h-4 text-[#FB923C] mt-0.5 shrink-0" />
            <div className="space-y-1.5">
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Web browsers stream your phone microphone live immediately. Need internal Android app playback (YouTube, Spotify, games)?
              </p>
              <button
                type="button"
                onClick={onOpenAndroidDownload}
                className="text-xs font-medium text-[#FB923C] hover:underline"
              >
                Get the native Android .apk via GitHub Builder
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Thumb-Zone Controls (>= 48px targets) */}
        <div className="space-y-3 pb-2">
          {isStreamingOrActive && (
            <button
              type="button"
              onClick={toggleMicMute}
              className={`w-full h-12 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                micMuted
                  ? "bg-[#18181B] border-[#EF4444]/60 text-[#FCA5A5]"
                  : "bg-[#111114] border-[#27272A] text-[#FAFAFA]"
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{micMuted ? "Unmute Microphone" : "Mute Microphone"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isStreamingOrActive) {
                stopStreaming();
              } else {
                void startStreaming();
              }
            }}
            className={`w-full h-14 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] ${
              isStreamingOrActive
                ? "bg-[#18181B] border border-[#EF4444]/50 text-[#FCA5A5]"
                : "bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#EA580C] text-[#09090B]"
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>
              {isStreamingOrActive ? "Stop Streaming" : "Start Streaming to PC"}
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
