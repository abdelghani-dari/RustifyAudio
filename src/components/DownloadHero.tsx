import { useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Laptop,
  Radio,
  Smartphone,
  X,
} from "lucide-react";
import { downloadMonorepoZip } from "../data/monorepoFiles";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { PWAInstallButton } from "./PWAInstallButton";

interface DownloadHeroProps {
  repoSlug: string;
  onRepoSlugChange: (slug: string) => void;
  modalPlatform: "windows" | "android" | null;
  onOpenModal: (platform: "windows" | "android") => void;
  onCloseModal: () => void;
  onOpenMobileSender: () => void;
}

function normalizeRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  const parts = cleaned.split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : "";
}

export function DownloadHero({
  repoSlug,
  onRepoSlugChange,
  modalPlatform,
  onOpenModal,
  onCloseModal,
  onOpenMobileSender,
}: DownloadHeroProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [repoInput, setRepoInput] = useState(repoSlug);
  const [repoSaved, setRepoSaved] = useState(false);

  const normalizedRepo = normalizeRepoSlug(repoSlug);
  const windowsReleaseUrl = normalizedRepo
    ? `https://github.com/${normalizedRepo}/releases/latest/download/rustifyAudio-windows-setup.exe`
    : null;
  const androidReleaseUrl = normalizedRepo
    ? `https://github.com/${normalizedRepo}/releases/latest/download/rustifyAudio-android.apk`
    : null;

  const handlePrimaryPlatformClick = (platform: "windows" | "android") => {
    const directUrl =
      platform === "windows" ? windowsReleaseUrl : androidReleaseUrl;
    if (directUrl) {
      const a = document.createElement("a");
      a.href = directUrl;
      a.rel = "noopener noreferrer";
      a.download =
        platform === "windows"
          ? "rustifyAudio-windows-setup.exe"
          : "rustifyAudio-android.apk";
      a.click();
      return;
    }
    onOpenModal(platform);
  };

  const handleDownloadBundle = async () => {
    setDownloadingZip(true);
    try {
      await downloadMonorepoZip("rustifyAudio-complete.zip");
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleSaveRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = normalizeRepoSlug(repoInput);
    onRepoSlugChange(valid);
    setRepoInput(valid);
    setRepoSaved(true);
    window.setTimeout(() => setRepoSaved(false), 1800);
  };

  const windowsStatusText = windowsReleaseUrl
    ? "Direct .exe ready · GitHub Releases"
    : isInstalled
      ? "Desktop PWA installed · Sync GitHub for .exe"
      : isInstallable
        ? "Install Desktop PWA now · Sync GitHub for .exe"
        : "Windows 11 (.exe via GitHub · Instant Web App)";

  const androidStatusText = androidReleaseUrl
    ? "Direct .apk ready · GitHub Releases"
    : "Stream now via Mobile PWA · Sync GitHub for .apk";

  return (
    <section
      id="download"
      className="relative overflow-hidden border-b border-[#1F1F23]"
    >
      {/* Subtle warm Rust-orange ambient top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-24 h-80"
        style={{
          background:
            "radial-gradient(ellipse 56% 65% at 50% 0%, rgba(249, 115, 22, 0.15) 0%, rgba(234, 88, 12, 0.04) 45%, transparent 75%)",
        }}
      />

      <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-16 pb-16 sm:pt-24 sm:pb-20 text-center">
        <h1 className="font-display font-bold tracking-tight text-[#FAFAFA] text-[clamp(2.25rem,4.8vw,3.75rem)] leading-[1.08] max-w-3xl mx-auto">
          Phone audio on your PC.{" "}
          <span className="bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] bg-clip-text text-transparent">
            Zero lag, zero cloud.
          </span>
        </h1>

        <p className="mt-5 text-base sm:text-lg text-[#A1A1AA] max-w-xl mx-auto leading-relaxed">
          Scan one QR code to stream live audio right now via the installable PWA, or sync once to GitHub to auto-build native Windows{" "}
          <span className="font-mono text-sm text-[#FAFAFA]">.exe</span> and Android{" "}
          <span className="font-mono text-sm text-[#FAFAFA]">.apk</span> installers.
        </p>

        {/* Separate Windows & Android Download Actions with Clear Status */}
        <div className="mt-9 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto">
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => handlePrimaryPlatformClick("windows")}
              className="w-full h-12 px-6 inline-flex items-center justify-center gap-2.5 rounded-lg bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#EA580C] text-[#09090B] text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
            >
              <Laptop className="w-4 h-4 shrink-0" />
              <span>
                {windowsReleaseUrl ? "Download Windows (.exe)" : "Download for Windows"}
              </span>
            </button>
            <span className="mt-2 text-[11px] text-[#71717A]">{windowsStatusText}</span>
          </div>

          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => handlePrimaryPlatformClick("android")}
              className="w-full h-12 px-6 inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#111114] border border-[#27272A] text-[#FAFAFA] text-sm font-medium hover:border-[#F97316]/60 hover:bg-[#18181B] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-[#FB923C] shrink-0" />
              <span>
                {androidReleaseUrl ? "Download Android (.apk)" : "Download for Android"}
              </span>
            </button>
            <span className="mt-2 text-[11px] text-[#71717A]">{androidStatusText}</span>
          </div>
        </div>

        {/* Instant In-App PWA Install & Mobile Sender Quick Row */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
          <PWAInstallButton label="Install Standalone App" variant="subtle" />
          <button
            type="button"
            onClick={onOpenMobileSender}
            className="inline-flex items-center gap-2 rounded-md border border-[#27272A] bg-[#111114] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] hover:border-[#F97316]/60 hover:bg-[#18181B] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>Open Mobile Sender (Phone Mode)</span>
          </button>
        </div>

        {/* Clean Unboxed Metadata Line */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#71717A]">
          <span>48 kHz 16-bit PCM</span>
          <span aria-hidden="true">·</span>
          <span>Live WebRTC + Native UDP</span>
          <span aria-hidden="true">·</span>
          <span>QR pairing only</span>
          <span aria-hidden="true">·</span>
          <span>No accounts</span>
        </div>

        {normalizedRepo && (
          <div className="mt-4 flex items-center justify-center gap-3 text-xs text-[#A1A1AA]">
            <span>
              Connected to GitHub Releases:{" "}
              <span className="font-mono text-[#FB923C]">{normalizedRepo}</span>
            </span>
            <button
              type="button"
              onClick={() => onOpenModal("windows")}
              className="text-[#71717A] hover:text-[#FAFAFA] underline underline-offset-4 transition-colors"
            >
              Configure
            </button>
          </div>
        )}
      </div>

      {/* Platform-Focused Executable & PWA Setup Sheet */}
      {modalPlatform && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-dialog-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          onClick={onCloseModal}
        >
          <div
            className="w-full max-w-lg bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#27272A] flex items-center justify-between gap-4">
              <div>
                <h2
                  id="download-dialog-title"
                  className="font-display text-base font-semibold text-[#FAFAFA]"
                >
                  {modalPlatform === "windows"
                    ? "Get rustifyAudio for Windows 11"
                    : "Get rustifyAudio for Android"}
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {modalPlatform === "windows"
                    ? "Use instantly as a Desktop PWA or build the native .exe via GitHub"
                    : "Stream right now in Mobile Mode or build the native .apk via GitHub"}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close download dialog"
                className="p-2 text-[#A1A1AA] hover:text-[#FAFAFA] rounded-md transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Instant Option: Zero-Compile PWA / Mobile Sender */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#FAFAFA]">
                  1. Use right now (zero installation required)
                </h3>
                {modalPlatform === "windows" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    {isInstallable ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await install();
                          onCloseModal();
                        }}
                        className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Install Desktop App Now (PWA)</span>
                      </button>
                    ) : (
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {isInstalled
                          ? "rustifyAudio is already installed as a standalone desktop app. Scroll down to display your live pairing QR code."
                          : "Click the install icon in your browser address bar to pin rustifyAudio as a standalone Windows window, or scan the QR code right below."}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onCloseModal();
                        onOpenMobileSender();
                      }}
                      className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Open Mobile Sender Right Now</span>
                    </button>
                    <PWAInstallButton label="Install on Phone" variant="subtle" />
                  </div>
                )}
              </div>

              {/* Native Executable Option: 1-Click GitHub Cloud Builder (No ZIP Needed) */}
              <div className="pt-5 border-t border-[#27272A] space-y-3">
                <h3 className="text-xs font-semibold text-[#FAFAFA]">
                  2. Get the native{" "}
                  <span className="font-mono text-[#FB923C]">
                    {modalPlatform === "windows"
                      ? "rustifyAudio-windows-setup.exe"
                      : "rustifyAudio-android.apk"}
                  </span>{" "}
                  (no ZIP needed)
                </h3>
                <ol className="space-y-2 text-xs text-[#A1A1AA] leading-relaxed list-decimal list-inside">
                  <li>
                    Sync this workspace to GitHub using the{" "}
                    <span className="text-[#FAFAFA] font-medium">GitHub</span>{" "}
                    button in AI Studio.
                  </li>
                  <li>
                    The included root workflow automatically builds both the signed{" "}
                    <span className="font-mono text-[#FAFAFA]">.exe</span> and{" "}
                    <span className="font-mono text-[#FAFAFA]">.apk</span> in GitHub{" "}
                    <span className="text-[#FAFAFA] font-medium">Releases</span> (~3 min).
                  </li>
                  <li>
                    Paste your repo below so the Windows and Android buttons download the{" "}
                    <span className="font-mono text-[#FAFAFA]">.exe</span> and{" "}
                    <span className="font-mono text-[#FAFAFA]">.apk</span> directly.
                  </li>
                </ol>

                <form onSubmit={handleSaveRepo} className="pt-1 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder="your-username/rustifyAudio"
                      aria-label="GitHub repository slug"
                      className="flex-1 h-9 px-3 bg-[#09090B] border border-[#27272A] rounded-md text-xs font-mono text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-[#F97316]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3.5 text-xs font-medium bg-[#18181B] border border-[#27272A] rounded-md text-[#FAFAFA] hover:border-[#F97316] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {repoSaved ? (
                        <span className="inline-flex items-center gap-1 text-[#22C55E]">
                          <Check className="w-3.5 h-3.5" />
                          Linked
                        </span>
                      ) : (
                        "Link Releases"
                      )}
                    </button>
                  </div>

                  {normalizedRepo && (
                    <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                      <a
                        href={windowsReleaseUrl ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                      >
                        <span>Download Windows .exe</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={androidReleaseUrl ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                      >
                        <span>Download Android .apk</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </form>
              </div>

              {/* Quiet Offline Local Fallback */}
              <div className="pt-4 border-t border-[#27272A] flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#71717A]">
                  Prefer building offline on your own PC?
                </span>
                <button
                  type="button"
                  onClick={handleDownloadBundle}
                  disabled={downloadingZip}
                  className="text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {downloadingZip ? "Packaging..." : "Download Source ZIP"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
