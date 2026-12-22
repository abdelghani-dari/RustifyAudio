import { Laptop, ShieldCheck, Smartphone } from "lucide-react";
import { RustifyLogo } from "./RustifyLogo";

export interface ReleaseMeta {
  repo: string;
  tag: string;
  version: string;
  publishedAt: string | null;
  windowsUrl: string;
  windowsSizeBytes: number | null;
  androidUrl: string;
  androidSizeBytes: number | null;
  checksumUrl: string;
}

interface DownloadHeroProps {
  release: ReleaseMeta;
  onOpenReceiver: () => void;
}

function formatSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function DownloadHero({ release, onOpenReceiver }: DownloadHeroProps) {
  const winSize = formatSize(release.windowsSizeBytes);
  const andSize = formatSize(release.androidSizeBytes);

  return (
    <section
      id="download"
      className="relative flex-1 flex items-center justify-center overflow-hidden"
    >
      {/* Subtle warm Rust-orange ambient top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-28 h-96"
        style={{
          background:
            "radial-gradient(ellipse 52% 65% at 50% 0%, rgba(249, 115, 22, 0.14) 0%, rgba(234, 88, 12, 0.04) 48%, transparent 78%)",
        }}
      />

      <div className="relative z-10 w-full max-w-2xl mx-auto px-6 sm:px-8 py-20 sm:py-28 flex flex-col items-center text-center">
        {/* Centered Brand Mark */}
        <div className="mb-8 p-1 rounded-2xl shadow-[0_12px_36px_rgba(234,88,12,0.22)]">
          <RustifyLogo size={58} />
        </div>

        {/* Minimalist Display Headline */}
        <h1 className="font-display font-bold tracking-tight text-[#FAFAFA] text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.08] max-w-xl">
          Phone audio on your PC.{" "}
          <span className="bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] bg-clip-text text-transparent">
            Zero lag.
          </span>
        </h1>

        {/* Direct Latest Executable Download Buttons */}
        <div className="mt-11 w-full max-w-lg grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col items-center">
            <a
              href={release.windowsUrl}
              download="rustifyAudio-windows-setup.exe"
              rel="noopener noreferrer"
              className="w-full h-14 px-6 inline-flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] text-sm font-semibold border border-[#FDBA74]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_10px_28px_rgba(234,88,12,0.28)] hover:brightness-105 active:scale-[0.985] transition-all whitespace-nowrap"
            >
              <Laptop className="w-4 h-4 shrink-0" />
              <span>Download Windows</span>
            </a>
            <span className="mt-2.5 text-xs font-mono tabular-nums text-[#71717A]">
              Windows 11 · .exe{winSize ? ` · ${winSize}` : ""}
            </span>
          </div>

          <div className="flex flex-col items-center">
            <a
              href={release.androidUrl}
              download="rustifyAudio-android.apk"
              rel="noopener noreferrer"
              className="w-full h-14 px-6 inline-flex items-center justify-center gap-3 rounded-2xl bg-[#131318] text-[#FAFAFA] text-sm font-semibold border border-[#2C2C36] shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_8px_24px_rgba(0,0,0,0.45)] hover:border-[#FB923C]/65 hover:bg-[#181820] active:scale-[0.985] transition-all whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4 text-[#FB923C] shrink-0" />
              <span>Download Android</span>
            </a>
            <span className="mt-2.5 text-xs font-mono tabular-nums text-[#71717A]">
              Android 10+ · .apk{andSize ? ` · ${andSize}` : ""}
            </span>
          </div>
        </div>

        {/* Clean Unboxed Release Metadata */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-[#71717A]">
          <span className="font-mono tabular-nums text-[#A1A1AA]">
            {release.tag}
          </span>
          <span aria-hidden="true">·</span>
          <span>48 kHz PCM</span>
          <span aria-hidden="true">·</span>
          <span>QR Pairing</span>
          <span aria-hidden="true">·</span>
          <a
            href={release.checksumUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#FB923C] transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>SHA-256 Verified</span>
          </a>
        </div>

        {/* Quiet Link to Live Web Receiver */}
        <div className="mt-8">
          <button
            type="button"
            onClick={onOpenReceiver}
            className="text-xs font-medium text-[#71717A] hover:text-[#FAFAFA] transition-colors underline underline-offset-4 decoration-[#27272A] hover:decoration-[#FB923C] cursor-pointer"
          >
            Or open the live web receiver
          </button>
        </div>
      </div>
    </section>
  );
}
