import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useReceiverSimulation } from "./hooks/useReceiverSimulation";
import { useLiveWebRtcReceiver } from "./hooks/useLiveWebRtcReceiver";
import { RustifyLogo } from "./components/RustifyLogo";
import { DownloadHero } from "./components/DownloadHero";
import { ReceiverView } from "./components/ReceiverView";
import { HowItWorks } from "./components/HowItWorks";
import { MobileSenderView } from "./components/MobileSenderView";
import { OfflineIndicator } from "./components/PWAInstallButton";
import { SourceExplorerView } from "./components/SourceExplorerView";
import { ProtocolBuildView } from "./components/ProtocolBuildView";

const REPO_STORAGE_KEY = "rustifyAudio_github_repo";

function getInitialPairToken(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return params.get("pair")?.trim() ?? "";
}

export default function App() {
  const initialPair = getInitialPairToken();
  const [mobileMode, setMobileMode] = useState<boolean>(Boolean(initialPair));
  const [devView, setDevView] = useState<null | "source" | "protocol">(null);
  const [downloadModalPlatform, setDownloadModalPlatform] = useState<
    "windows" | "android" | null
  >(null);
  const [repoSlug, setRepoSlug] = useState<string>(() => {
    try {
      return window.localStorage.getItem(REPO_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const sim = useReceiverSimulation();
  const { live: liveWebRtc, unlockAudio } = useLiveWebRtcReceiver(
    sim.token,
    !mobileMode && sim.running,
    sim.volume,
    sim.muted
  );

  useEffect(() => {
    try {
      if (repoSlug) {
        window.localStorage.setItem(REPO_STORAGE_KEY, repoSlug);
      } else {
        window.localStorage.removeItem(REPO_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [repoSlug]);

  if (mobileMode) {
    return (
      <>
        <MobileSenderView
          initialToken={initialPair}
          onExitMobile={() => {
            setMobileMode(false);
            if (window.location.search.includes("pair=")) {
              window.history.replaceState({}, "", "/");
            }
          }}
          onOpenAndroidDownload={() => {
            setMobileMode(false);
            setDownloadModalPlatform("android");
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const scrollToSection = (id: string) => {
    if (devView !== null) {
      setDevView(null);
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      }, 40);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#09090B]/90 backdrop-blur-md border-b border-[#1F1F23]">
        <div className="max-w-5xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Custom Logo + Single-Element Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setDevView(null);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <RustifyLogo size={28} />
            <span className="font-display text-base font-bold tracking-tight text-[#FAFAFA] group-hover:text-[#FB923C] transition-colors">
              rustifyAudio
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]"
          >
            <button
              type="button"
              onClick={() => scrollToSection("download")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("receiver")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Receiver
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("how-it-works")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
          </nav>

          {/* Zone 3: Single Primary Action Button */}
          <button
            type="button"
            onClick={() => {
              setDevView(null);
              setDownloadModalPlatform("windows");
            }}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#EA580C] text-[#09090B] hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Download App
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {devView === null ? (
          <>
            <DownloadHero
              repoSlug={repoSlug}
              onRepoSlugChange={setRepoSlug}
              modalPlatform={downloadModalPlatform}
              onOpenModal={setDownloadModalPlatform}
              onCloseModal={() => setDownloadModalPlatform(null)}
              onOpenMobileSender={() => setMobileMode(true)}
            />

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

            <HowItWorks />
          </>
        ) : (
          <div className="max-w-7xl mx-auto px-6 sm:px-8 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#27272A]">
              <button
                type="button"
                onClick={() => setDevView(null)}
                className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to rustifyAudio</span>
              </button>

              <div className="inline-flex items-center gap-1 p-1 bg-[#111114] border border-[#27272A] rounded-md">
                <button
                  type="button"
                  onClick={() => setDevView("source")}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    devView === "source"
                      ? "bg-[#18181B] text-[#FAFAFA]"
                      : "text-[#71717A] hover:text-[#FAFAFA]"
                  }`}
                >
                  Source Code
                </button>
                <button
                  type="button"
                  onClick={() => setDevView("protocol")}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    devView === "protocol"
                      ? "bg-[#18181B] text-[#FAFAFA]"
                      : "text-[#71717A] hover:text-[#FAFAFA]"
                  }`}
                >
                  Protocol & Build
                </button>
              </div>
            </div>

            {devView === "source" ? (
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
      <footer className="border-t border-[#1F1F23]">
        <div className="max-w-5xl mx-auto px-6 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <div className="flex items-center gap-2.5">
            <RustifyLogo size={20} />
            <span className="font-display font-medium text-[#A1A1AA]">
              rustifyAudio
            </span>
            <span aria-hidden="true">·</span>
            <span>Local LAN audio bridge</span>
          </div>

          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setDevView("source");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap cursor-pointer"
            >
              Developer Source & Protocol
            </button>
            <button
              type="button"
              onClick={() => setDownloadModalPlatform("android")}
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap cursor-pointer"
            >
              GitHub Release Builder
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
