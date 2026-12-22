import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { MONOREPO_TREE } from "../data/monorepoFiles";
import { fnv1a32Hex } from "../hooks/useReceiverSimulation";

interface ProtocolBuildViewProps {
  token: string;
  port: number;
  channels: 1 | 2;
}

interface CommandBlockProps {
  title: string;
  description: string;
  command: string;
}

function CommandBlock({ title, description, command }: CommandBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#27272A] flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium text-[#FAFAFA]">{title}</h3>
          <p className="text-xs text-[#A1A1AA] mt-0.5">{description}</p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#09090B] border border-[#27272A] rounded-md text-[#FAFAFA] hover:border-[#F97316] transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#22C55E]" />
              <span className="text-[#22C55E]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 bg-[#09090B] text-xs font-mono text-[#D4D4D8] overflow-x-auto leading-relaxed">
        {command}
      </pre>
    </div>
  );
}

export function ProtocolBuildView({ token, port, channels }: ProtocolBuildViewProps) {
  const payloadBytes = channels === 2 ? 960 : 480;
  const totalDatagramBytes = 20 + payloadBytes;

  const headerFields = [
    {
      offset: "0..4",
      size: "4 B",
      field: "magic",
      encoding: 'ASCII "RFA1" (0x52464131)',
      purpose: "Fast constant-time magic check rejecting unrelated LAN packets.",
    },
    {
      offset: "4..8",
      size: "4 B",
      field: "token_hash",
      encoding: `u32 BE (${fnv1a32Hex(token)})`,
      purpose: "FNV-1a 32-bit hash of the QR session token; isolates active session.",
    },
    {
      offset: "8..12",
      size: "4 B",
      field: "seq",
      encoding: "u32 BE (wrapping)",
      purpose: "Monotonic frame counter for out-of-order rejection and loss tracking.",
    },
    {
      offset: "12..16",
      size: "4 B",
      field: "timestamp_us",
      encoding: "u32 BE (µs monotonic)",
      purpose: "Sender elapsedRealtimeNanos/1000 for RFC 3550 inter-arrival jitter.",
    },
    {
      offset: "16",
      size: "1 B",
      field: "channels",
      encoding: `u8 (${channels})`,
      purpose: "1 = Mono, 2 = Stereo. Receiver upmixes/downmixes on stack if needed.",
    },
    {
      offset: "17",
      size: "1 B",
      field: "flags",
      encoding: "u8 bitfield",
      purpose: "Bit 0: 0 = System Playback (AudioPlaybackCapture), 1 = Microphone.",
    },
    {
      offset: "18..20",
      size: "2 B",
      field: "payload_len",
      encoding: `u16 BE (${payloadBytes} B)`,
      purpose: "Exact byte length of PCM16 LE samples following the 20-byte header.",
    },
    {
      offset: `20..${totalDatagramBytes}`,
      size: `${payloadBytes} B`,
      field: "pcm_payload",
      encoding: "i16 LE interleaved",
      purpose: `5 ms audio chunk (240 frames @ 48 kHz). Total UDP = ${totalDatagramBytes} B (< 1472 B MTU).`,
    },
  ];

  const firewallCmd = `netsh advfirewall firewall add rule name="rustifyAudio UDP" dir=in action=allow protocol=UDP localport=${port}`;

  const windowsBuildCmd = `# Option A: Double-click install-windows.bat in the extracted rustifyAudio folder
# Option B: Manual CLI build (Rust + Node.js 20+)
cd rustifyAudio/desktop
npm install
npx tauri icon src-tauri/icons/icon.svg
npx tauri build`;

  const androidBuildCmd = `# Option A (Recommended): Push the folder to GitHub -> Actions builds rustifyAudio-android.apk automatically
# Option B: Local build (JDK 17 + Gradle 8.9 + Android SDK API 35)
cd rustifyAudio/android
gradle assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk`;

  return (
    <div className="space-y-10">
      {/* Binary UDP Packet Specification */}
      <section className="space-y-4">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-[#FAFAFA]">
            UDP Binary Framing & Build Reference
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Fixed 20-byte header shared verbatim between Rust (<span className="font-mono text-[#FAFAFA]">protocol.rs</span>) and Kotlin (<span className="font-mono text-[#FAFAFA]">PacketBuilder.kt</span>).
          </p>
        </div>

        <div className="bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#27272A] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#A1A1AA]">
            <span>Header: 20 bytes big-endian</span>
            <span>
              48 kHz · 16-bit LE · {channels === 2 ? "Stereo" : "Mono"} · {totalDatagramBytes} B / packet · 200 pkt/s
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#27272A] text-[#71717A]">
                  <th className="py-3 px-4 font-medium">Offset</th>
                  <th className="py-3 px-4 font-medium">Size</th>
                  <th className="py-3 px-4 font-medium">Field</th>
                  <th className="py-3 px-4 font-medium">Encoding</th>
                  <th className="py-3 px-4 font-medium">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F23]">
                {headerFields.map((row) => (
                  <tr key={row.field} className="hover:bg-[#151519]">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                      {row.offset}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#D4D4D8] whitespace-nowrap">
                      {row.size}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#FB923C] whitespace-nowrap">
                      {row.field}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#FAFAFA] whitespace-nowrap">
                      {row.encoding}
                    </td>
                    <td className="py-2.5 px-4 text-[#A1A1AA]">{row.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Firewall & Build Commands */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
          Windows 11 Firewall & Build Commands
        </h2>

        <CommandBlock
          title="1. Windows Defender Firewall UDP Rule"
          description="Automatically executed by install-windows.bat, or run once manually in elevated PowerShell."
          command={firewallCmd}
        />

        <CommandBlock
          title="2. Build Windows 11 Desktop Receiver (.exe)"
          description="Compiles the lock-free WASAPI receiver into a lightweight WebView2 installer."
          command={windowsBuildCmd}
        />

        <CommandBlock
          title="3. Build Native Android Sender (.apk)"
          description="Builds an installable, signed Android 10+ APK supporting AudioPlaybackCapture and AudioRecord."
          command={androidBuildCmd}
        />
      </section>

      {/* Monorepo Structure */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
          Complete Repository Tree
        </h2>
        <CommandBlock
          title="rustifyAudio Package Layout"
          description="Exact structure exported inside rustifyAudio-complete.zip with zero missing build files."
          command={MONOREPO_TREE}
        />
      </section>
    </div>
  );
}
