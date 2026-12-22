import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";

export interface OutputDeviceOption {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface QrPairingPayload {
  ip: string;
  port: number;
  token: string;
  sr: number;
  ch: 1 | 2;
}

export interface LiveTelemetry {
  running: boolean;
  streaming: boolean;
  sourceMode: "Idle" | "Listening" | "System Playback" | "Microphone";
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  bufferFillMs: number;
  packetsReceived: number;
  packetsLost: number;
  packetsLate: number;
  underruns: number;
}

const DEFAULT_WASAPI_DEVICES: OutputDeviceOption[] = [
  { id: "wasapi-default", name: "Speakers (Realtek High Definition Audio)", isDefault: true },
  { id: "wasapi-dac", name: "Headphones (USB-C DAC 48 kHz WASAPI)", isDefault: false },
  { id: "wasapi-hdmi", name: "Studio Display (NVIDIA High Definition Audio)", isDefault: false },
  { id: "wasapi-spdif", name: "Digital Output (Optical S/PDIF)", isDefault: false },
];

const TOKEN_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function createSessionToken(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => TOKEN_CHARS[b % TOKEN_CHARS.length]).join("");
}

export function fnv1a32Hex(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return "0x" + (hash >>> 0).toString(16).padStart(8, "0").toUpperCase();
}

export function useReceiverSimulation() {
  const [qrMode, setQrMode] = useState<"web" | "udp">("web");
  const [lanIp, setLanIp] = useState("192.168.1.42");
  const [port, setPort] = useState(48720);
  const [token, setToken] = useState(() => createSessionToken());
  const [channels, setChannels] = useState<1 | 2>(2);
  const [devices] = useState<OutputDeviceOption[]>(DEFAULT_WASAPI_DEVICES);
  const [selectedDeviceId, setSelectedDeviceId] = useState(DEFAULT_WASAPI_DEVICES[0].id);

  const [running, setRunning] = useState(true);
  const [simulatingPhone, setSimulatingPhone] = useState(false);
  const [simSource, setSimSource] = useState<"System Playback" | "Microphone">("System Playback");
  const [simLossRatePct, setSimLossRatePct] = useState(0.2);
  const [audibleTestTone, setAudibleTestTone] = useState(false);

  const [bufferMs, setBufferMs] = useState(40);
  const [volume, setVolume] = useState(50);
  const [muted, setMuted] = useState(false);

  const [qrSvg, setQrSvg] = useState<string>("");

  const [telemetry, setTelemetry] = useState<LiveTelemetry>({
    running: true,
    streaming: false,
    sourceMode: "Listening",
    latencyMs: 0,
    jitterMs: 0,
    packetLossPct: 0,
    bufferFillMs: 0,
    packetsReceived: 0,
    packetsLost: 0,
    packetsLate: 0,
    underruns: 0,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const oscNodesRef = useRef<OscillatorNode[]>([]);
  const pulseTimerRef = useRef<number | null>(null);

  const countersRef = useRef({
    rx: 0,
    lost: 0,
    late: 0,
    underruns: 0,
    fillMs: 40,
    jitterMs: 1.1,
  });

  const payload: QrPairingPayload = useMemo(
    () => ({
      ip: lanIp.trim() || "192.168.1.42",
      port,
      token,
      sr: 48000,
      ch: channels,
    }),
    [lanIp, port, token, channels]
  );

  const payloadJson = useMemo(() => JSON.stringify(payload), [payload]);

  const webPairingUrl = useMemo(() => {
    if (typeof window === "undefined") return `/?pair=${token}`;
    return `${window.location.origin}/?pair=${encodeURIComponent(token)}`;
  }, [token]);

  const activeQrContent = qrMode === "web" ? webPairingUrl : payloadJson;

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(activeQrContent, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      color: {
        dark: "#09090B",
        light: "#FAFAFA",
      },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg("");
      });
    return () => {
      cancelled = true;
    };
  }, [activeQrContent]);

  const stopAudioEngine = useCallback(() => {
    if (pulseTimerRef.current !== null) {
      window.clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    oscNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped
      }
    });
    oscNodesRef.current = [];
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    gainNodeRef.current = null;
  }, []);

  useEffect(() => {
    if (!running || !simulatingPhone || !audibleTestTone) {
      stopAudioEngine();
      return;
    }

    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx({ sampleRate: 48000 });
    const masterGain = ctx.createGain();
    const initialGain = muted ? 0 : (volume / 100) * 0.08;
    masterGain.gain.setValueAtTime(initialGain, ctx.currentTime);
    masterGain.connect(ctx.destination);

    const freqs = channels === 2 ? [220, 261.63, 329.63] : [220];
    const oscs = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      const chGain = ctx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      chGain.gain.setValueAtTime(idx === 0 ? 0.6 : 0.25, ctx.currentTime);
      osc.connect(chGain);
      chGain.connect(masterGain);
      osc.start();
      return osc;
    });

    audioCtxRef.current = ctx;
    gainNodeRef.current = masterGain;
    oscNodesRef.current = oscs;

    return () => {
      stopAudioEngine();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, simulatingPhone, audibleTestTone, channels, stopAudioEngine]);

  useEffect(() => {
    const ctx = audioCtxRef.current;
    const gain = gainNodeRef.current;
    if (!ctx || !gain) return;
    const target = muted ? 0 : (volume / 100) * 0.08;
    gain.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
  }, [volume, muted]);

  useEffect(() => {
    if (!running) {
      setSimulatingPhone(false);
      countersRef.current = {
        rx: 0,
        lost: 0,
        late: 0,
        underruns: 0,
        fillMs: 0,
        jitterMs: 0,
      };
      setTelemetry({
        running: false,
        streaming: false,
        sourceMode: "Idle",
        latencyMs: 0,
        jitterMs: 0,
        packetLossPct: 0,
        bufferFillMs: 0,
        packetsReceived: 0,
        packetsLost: 0,
        packetsLate: 0,
        underruns: 0,
      });
      return;
    }

    if (!simulatingPhone) {
      setTelemetry((prev) => ({
        ...prev,
        running: true,
        streaming: false,
        sourceMode: "Listening",
        latencyMs: 0,
        jitterMs: 0,
        bufferFillMs: 0,
      }));
      return;
    }

    countersRef.current.fillMs = bufferMs;
    const timer = window.setInterval(() => {
      const expectedPerTick = 50;
      const lossProb = simLossRatePct / 100;
      let droppedThisTick = 0;
      let lateThisTick = 0;

      for (let i = 0; i < expectedPerTick; i++) {
        const r = Math.random();
        if (r < lossProb) {
          droppedThisTick++;
        } else if (r < lossProb * 1.25) {
          lateThisTick++;
        }
      }

      const c = countersRef.current;
      c.rx += expectedPerTick - droppedThisTick;
      c.lost += droppedThisTick;
      c.late += lateThisTick;

      const instantJitter = 0.65 + simLossRatePct * 0.9 + Math.random() * 1.1;
      c.jitterMs = c.jitterMs * 0.75 + instantJitter * 0.25;

      const driftNoise = (Math.random() - 0.5) * (0.8 + c.jitterMs * 0.45);
      const dropImpact = droppedThisTick * 1.6;
      c.fillMs = Math.max(0, Math.min(50, c.fillMs * 0.6 + bufferMs * 0.4 + driftNoise - dropImpact));

      if (c.fillMs < 2.0 || (bufferMs < 8 && simLossRatePct > 1.5 && Math.random() < 0.2)) {
        c.underruns += 1;
        c.fillMs = Math.min(bufferMs, 3.0);
      }

      const total = c.rx + c.lost;
      const lossPct = total > 0 ? (c.lost / total) * 100 : 0;
      const totalLatency = 5.0 + c.fillMs + 3.0;

      setTelemetry({
        running: true,
        streaming: true,
        sourceMode: simSource,
        latencyMs: totalLatency,
        jitterMs: c.jitterMs,
        packetLossPct: lossPct,
        bufferFillMs: c.fillMs,
        packetsReceived: c.rx,
        packetsLost: c.lost,
        packetsLate: c.late,
        underruns: c.underruns,
      });
    }, 250);

    return () => window.clearInterval(timer);
  }, [running, simulatingPhone, simSource, simLossRatePct, bufferMs]);

  const toggleReceiver = useCallback(() => {
    setRunning((prev) => !prev);
  }, []);

  const toggleSimulation = useCallback(() => {
    if (!running) {
      setRunning(true);
      setSimulatingPhone(true);
      return;
    }
    setSimulatingPhone((prev) => !prev);
  }, [running]);

  const regenerateToken = useCallback(() => {
    setToken(createSessionToken());
    countersRef.current = {
      rx: 0,
      lost: 0,
      late: 0,
      underruns: 0,
      fillMs: bufferMs,
      jitterMs: 1.0,
    };
  }, [bufferMs]);

  return {
    qrMode,
    setQrMode,
    webPairingUrl,
    lanIp,
    setLanIp,
    port,
    setPort,
    token,
    channels,
    setChannels,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    running,
    toggleReceiver,
    simulatingPhone,
    toggleSimulation,
    simSource,
    setSimSource,
    simLossRatePct,
    setSimLossRatePct,
    audibleTestTone,
    setAudibleTestTone,
    bufferMs,
    setBufferMs,
    volume,
    setVolume,
    muted,
    setMuted,
    qrSvg,
    payload,
    payloadJson,
    telemetry,
    regenerateToken,
  };
}
