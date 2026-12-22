import { useCallback, useEffect, useRef, useState } from "react";

export interface WebRtcLiveState {
  signalingConnected: boolean;
  peerConnected: boolean;
  audioUnlocked: boolean;
  sourceLabel: string;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  packetsReceived: number;
  packetsLost: number;
  audioLevelPct: number;
  error: string | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function useLiveWebRtcReceiver(
  token: string,
  enabled: boolean,
  volume: number,
  muted: boolean
) {
  const [live, setLive] = useState<WebRtcLiveState>({
    signalingConnected: false,
    peerConnected: false,
    audioUnlocked: true,
    sourceLabel: "Mobile WebRTC",
    latencyMs: 0,
    jitterMs: 0,
    packetLossPct: 0,
    packetsReceived: 0,
    packetsLost: 0,
    audioLevelPct: 0,
    error: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);

  volumeRef.current = volume;
  mutedRef.current = muted;

  const teardownPeer = useCallback(() => {
    if (statsTimerRef.current !== null) {
      window.clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
      audioElRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    gainRef.current = null;
    analyserRef.current = null;
    setLive((prev) => ({
      ...prev,
      peerConnected: false,
      latencyMs: 0,
      jitterMs: 0,
      packetLossPct: 0,
      packetsReceived: 0,
      packetsLost: 0,
      audioLevelPct: 0,
    }));
  }, []);

  const unlockAudio = useCallback(async () => {
    try {
      if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume();
      }
      if (audioElRef.current) {
        await audioElRef.current.play();
      }
      setLive((prev) => ({ ...prev, audioUnlocked: true, error: null }));
    } catch {
      setLive((prev) => ({ ...prev, audioUnlocked: false }));
    }
  }, []);

  // Keep gain synced smoothly with volume/mute controls
  useEffect(() => {
    const gain = gainRef.current;
    const ctx = audioCtxRef.current;
    const target = muted ? 0 : volume / 100;
    if (gain && ctx) {
      gain.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
    }
    if (audioElRef.current) {
      audioElRef.current.volume = target;
      audioElRef.current.muted = muted;
    }
  }, [volume, muted]);

  useEffect(() => {
    if (!enabled || !token) {
      teardownPeer();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setLive((prev) => ({ ...prev, signalingConnected: false }));
      return;
    }

    let cancelled = false;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws/signal`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const createPeer = () => {
      teardownPeer();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ice", candidate: ev.candidate }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "disconnected" ||
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          teardownPeer();
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        // Hidden audio element ensures Chromium renders remote WebRTC MediaStream audio reliably
        const audioEl = new Audio();
        audioEl.srcObject = stream;
        audioEl.autoplay = true;
        audioEl.muted = mutedRef.current;
        audioEl.volume = mutedRef.current ? 0 : volumeRef.current / 100;
        audioElRef.current = audioEl;

        audioEl
          .play()
          .then(() => {
            if (!cancelled) {
              setLive((prev) => ({ ...prev, peerConnected: true, audioUnlocked: true }));
            }
          })
          .catch(() => {
            if (!cancelled) {
              setLive((prev) => ({ ...prev, peerConnected: true, audioUnlocked: false }));
            }
          });

        // Attach Web Audio analyser for live RMS level meter
        try {
          const ctx = new AudioContext();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;

          const data = new Uint8Array(analyser.frequencyBinCount);
          const tickLevel = () => {
            if (cancelled || !analyserRef.current) return;
            analyserRef.current.getByteTimeDomainData(data);
            let sumSq = 0;
            for (let i = 0; i < data.length; i++) {
              const norm = (data[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / data.length);
            const pct = Math.min(100, Math.round(rms * 260));
            setLive((prev) => (prev.audioLevelPct === pct ? prev : { ...prev, audioLevelPct: pct }));
            rafRef.current = requestAnimationFrame(tickLevel);
          };
          rafRef.current = requestAnimationFrame(tickLevel);
        } catch {
          // AudioContext meter optional if blocked
        }

        // Poll real WebRTC RTCPeerConnection stats every 250 ms
        statsTimerRef.current = window.setInterval(async () => {
          if (!pcRef.current || cancelled) return;
          try {
            const report = await pcRef.current.getStats();
            let rttMs = 0;
            let jitterMs = 0;
            let rx = 0;
            let lost = 0;
            let jbMs = 0;

            report.forEach((stat) => {
              if (stat.type === "candidate-pair" && stat.state === "succeeded") {
                if (typeof stat.currentRoundTripTime === "number") {
                  rttMs = stat.currentRoundTripTime * 1000;
                }
              }
              if (stat.type === "inbound-rtp" && stat.kind === "audio") {
                rx = typeof stat.packetsReceived === "number" ? stat.packetsReceived : 0;
                lost = typeof stat.packetsLost === "number" ? Math.max(0, stat.packetsLost) : 0;
                jitterMs = typeof stat.jitter === "number" ? stat.jitter * 1000 : 0;
                if (
                  typeof stat.jitterBufferDelay === "number" &&
                  typeof stat.jitterBufferEmittedCount === "number" &&
                  stat.jitterBufferEmittedCount > 0
                ) {
                  jbMs = (stat.jitterBufferDelay / stat.jitterBufferEmittedCount) * 1000;
                }
              }
            });

            const total = rx + lost;
            const lossPct = total > 0 ? (lost / total) * 100 : 0;
            const estimatedOneWay = Math.max(4, rttMs / 2 + jbMs);

            setLive((prev) => ({
              ...prev,
              latencyMs: estimatedOneWay,
              jitterMs,
              packetLossPct: lossPct,
              packetsReceived: rx,
              packetsLost: lost,
            }));
          } catch {
            // Ignore transient stats errors during teardown
          }
        }, 250);
      };

      return pc;
    };

    ws.onopen = () => {
      if (cancelled) return;
      setLive((prev) => ({ ...prev, signalingConnected: true, error: null }));
      ws.send(JSON.stringify({ type: "join", token, role: "receiver" }));
    };

    ws.onmessage = async (event) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
          source?: string;
        };

        if (msg.type === "offer" && msg.sdp) {
          const pc = createPeer();
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "answer", sdp: answer }));
          }
        } else if (msg.type === "ice" && msg.candidate && pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } else if (msg.type === "source-update" && msg.source) {
          setLive((prev) => ({ ...prev, sourceLabel: msg.source ?? "Mobile WebRTC" }));
        } else if (msg.type === "peer-disconnected") {
          teardownPeer();
        }
      } catch (err) {
        setLive((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : "WebRTC handshake failed",
        }));
      }
    };

    ws.onclose = () => {
      if (!cancelled) {
        setLive((prev) => ({ ...prev, signalingConnected: false }));
      }
    };

    return () => {
      cancelled = true;
      teardownPeer();
      ws.close();
      wsRef.current = null;
    };
  }, [token, enabled, teardownPeer]);

  return { live, unlockAudio };
}
