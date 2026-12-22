import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowLeft, Download, X } from "lucide-react";
import { useReceiverSimulation } from "./hooks/useReceiverSimulation";
import { useLiveWebRtcReceiver } from "./hooks/useLiveWebRtcReceiver";
import { RustifyLogo } from "./components/RustifyLogo";
import { DownloadHero, ReleaseMeta } from "./components/DownloadHero";
import { ReceiverView } from "./components/ReceiverView";
import { MobileSenderView } from "./components/MobileSenderView";
import { OfflineIndicator } from "./components/PWAInstallButton";
import { SourceExplorerView } from "./components/SourceExplorerView";
import { ProtocolBuildView } from "./components/ProtocolBuildView";

const DEFAULT_REPO = "abdelghani-dari/RustifyAudio";

const DEFAULT_RELEASE: ReleaseMeta = {
  repo: DEFAULT_REPO,
  tag: "v0.2.0",
  version: "0.2.0",
  publishedAt: null,
  windowsUrl: `https://github.com/${DEFAULT_REPO}/releases/latest/download/rustifyAudio-windows-setup.exe`,
  windowsSizeBytes: null,
  androidUrl: `https://github.com/${DEFAULT_REPO}/releases/latest/download/rustifyAudio-android.apk`,
  androidSizeBytes: null,
  checksumUrl: `https://github.com/${DEFAULT_REPO}/releases/latest/download/SHA256SUMS.txt`,
};

function getInitialPairToken(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return params.get("pair")?.trim() ?? "";
}

function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

type ActiveView = "download" | "receiver" | "source" | "protocol";

export default function App() {
  const initialPair = getInitialPairToken();
  const [mobileMode, setMobileMode] = useState<boolean>(Boolean(initialPair));
  const [view, setView] = useState<ActiveView>("download");
  const [release, setRelease] = useState<ReleaseMeta>(DEFAULT_RELEASE);
  const [freshTagNotice, setFreshTagNotice] = useState<string | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);

  const sim = useReceiverSimulation();
  const { live: liveWebRtc, unlockAudio } = useLiveWebRtcReceiver(
    sim.token,
    !mobileMode && view === "receiver" && sim.running,
    sim.volume,
    sim.muted
  );

  // Fetch latest GitHub Release metadata on load & check quietly every 10 minutes
  useEffect(() => {
    let initialTag: string | null = null;
    let active = true;

    const fetchRelease = async () => {
      try {
        const res = await fetch("/api/latest-release");
        if (!res.ok) return;
        const data = (await res.json()) as ReleaseMeta;
        if (!active || !data.tag) return;
        setRelease(data);
        if (initialTag === null) {
          initialTag = data.tag;
        } else if (data.tag !== initialTag) {
          setFreshTagNotice(data.tag);
          setDismissedUpdate(false);
        }
      } catch {
        // Keep reliable direct fallback URLs
      }
    };

    void fetchRelease();
    const timer = window.setInterval(() => void fetchRelease(), 600_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (mobileMode) {
    return (
      <>
        <MobileSenderView
          initialToken={initialPair}
          androidDownloadUrl={release.androidUrl}
          onExitMobile={() => {
            setMobileMode(false);
            if (window.location.search.includes("pair=")) {
              window.history.replaceState({}, "", "/");
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const primaryDirectUrl = isAndroidDevice()
    ? release.androidUrl
    : release.windowsUrl;
  const primaryDirectFilename = isAndroidDevice()
    ? "rustifyAudio-android.apk"
    : "rustifyAudio-windows-setup.exe";

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Strict 3-Zone Minimalist Top Bar */}
      <header className="sticky top-0 z-30 bg-[#09090B]/90 backdrop-blur-md border-b border-[#1D1D23]">
        <div className="max-w-5xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Logo & Wordmark */}
          <button
            type="button"
            onClick={() => setView("download")}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <RustifyLogo size={28} />
            <span className="font-display text-base font-bold tracking-tight text-[#FAFAFA] group-hover:text-[#FB923C] transition-colors">
              rustifyAudio
            </span>
          </button>

          {/* Zone 2: Minimal Single-Line Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]"
          >
            <button
              type="button"
              onClick={() => setView("download")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === "download"
                  ? "text-[#FAFAFA]"
                  : "hover:text-[#FAFAFA]"
              }`}
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => setView("receiver")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === "receiver"
                  ? "text-[#FAFAFA]"
                  : "hover:text-[#FAFAFA]"
              }`}
            >
              Receiver
            </button>
            <button
              type="button"
              onClick={() => setMobileMode(true)}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mobile
            </button>
          </nav>

          {/* Zone 3: Single Direct Latest Download CTA */}
          <a
            href={primaryDirectUrl}
            download={primaryDirectFilename}
            rel="noopener noreferrer"
            className="h-9 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-[#09090B] border border-[#FDBA74]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.38)] hover:brightness-105 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Download</span>
          </a>
        </div>
      </header>

      {/* Active Stage */}
      <main className="flex-1 flex flex-col">
        {view === "download" && (
          <DownloadHero
            release={release}
            onOpenReceiver={() => setView("receiver")}
          />
        )}

        {view === "receiver" && (
          <div className="flex-1 flex flex-col justify-center">
            <ReceiverView
              qrMode={sim.qrMode}
              onQrModeChange={sim.setQrMode}
              webPairingUrl={sim.webPairingUrl}
              lanIp={sim.lanIp}
              onLanIpChange={sim.setLanIp}
              port={sim.port}
              onPortChange={sim.setPort}
              channels={sim.channels}
              onChannelsChange={sim.setChannels}
              devices={sim.devices}
              selectedDeviceId={sim.selectedDeviceId}
              onSelectDevice={sim.setSelectedDeviceId}
              running={sim.running}
              onToggleReceiver={sim.toggleReceiver}
              bufferMs={sim.bufferMs}
              onBufferMsChange={sim.setBufferMs}
              volume={sim.volume}
              onVolumeChange={sim.setVolume}
              muted={sim.muted}
              onToggleMute={() => sim.setMuted((m) => !m)}
              qrSvg={sim.qrSvg}
              payload={sim.payload}
              payloadJson={sim.payloadJson}
              telemetry={sim.telemetry}
              liveWebRtc={liveWebRtc}
              onUnlockAudio={() => void unlockAudio()}
              onRegenerateToken={sim.regenerateToken}
              simulatingPhone={sim.simulatingPhone}
              onToggleSimulation={sim.toggleSimulation}
              simSource={sim.simSource}
              onSimSourceChange={sim.setSimSource}
              simLossRatePct={sim.simLossRatePct}
              onSimLossRateChange={sim.setSimLossRatePct}
              audibleTestTone={sim.audibleTestTone}
              onToggleAudibleTone={() => sim.setAudibleTestTone((t) => !t)}
            />
          </div>
        )}

        {(view === "source" || view === "protocol") && (
          <div className="max-w-7xl w-full mx-auto px-6 sm:px-8 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#22222A]">
              <button
                type="button"
                onClick={() => setView("download")}
                className="inline-flex items-center gap-2.5 text-sm text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <div className="inline-flex items-center gap-1 p-1 bg-[#111116] border border-[#25252E] rounded-xl">
                <button
                  type="button"
                  onClick={() => setView("source")}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    view === "source"
                      ? "bg-[#1A1A22] text-[#FAFAFA]"
                      : "text-[#71717A] hover:text-[#FAFAFA]"
                  }`}
                >
                  Source
                </button>
                <button
                  type="button"
                  onClick={() => setView("protocol")}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    view === "protocol"
                      ? "bg-[#1A1A22] text-[#FAFAFA]"
                      : "text-[#71717A] hover:text-[#FAFAFA]"
                  }`}
                >
                  Protocol
                </button>
              </div>
            </div>

            {view === "source" ? (
              <SourceExplorerView />
            ) : (
              <ProtocolBuildView
                token={sim.token}
                port={sim.port}
                channels={sim.channels}
              />
            )}
          </div>
        )}
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-[#1D1D23]">
        <div className="max-w-5xl mx-auto px-6 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <div className="flex items-center gap-2.5">
            <RustifyLogo size={18} />
            <span className="font-display font-medium text-[#A1A1AA]">
              rustifyAudio
            </span>
          </div>

          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setView("receiver")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap cursor-pointer"
            >
              Web Receiver
            </button>
            <button
              type="button"
              onClick={() => setMobileMode(true)}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap cursor-pointer"
            >
              Mobile Sender
            </button>
            <button
              type="button"
              onClick={() => setView("source")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap cursor-pointer"
            >
              Source
            </button>
          </div>
        </div>
      </footer>

      {/* Optional Floating Release Update Button (appears when a newer release drops live) */}
      {freshTagNotice && !dismissedUpdate && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-1.5 pl-4 pr-2 py-2 rounded-2xl bg-[#15151B]/95 backdrop-blur-md border border-[#FB923C]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_12px_32px_rgba(0,0,0,0.6)]">
          <a
            href={primaryDirectUrl}
            download={primaryDirectFilename}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#FAFAFA] hover:text-[#FDBA74] transition-colors whitespace-nowrap"
          >
            <ArrowDownToLine className="w-4 h-4 text-[#FB923C] shrink-0" />
            <span>Update {freshTagNotice}</span>
          </a>
          <button
            type="button"
            onClick={() => setDismissedUpdate(true)}
            aria-label="Dismiss update notification"
            className="p-1.5 text-[#71717A] hover:text-[#FAFAFA] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
