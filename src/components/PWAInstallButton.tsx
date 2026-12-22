import { useState } from "react";
import { Download, WifiOff, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

interface PWAInstallButtonProps {
  label?: string;
  variant?: "primary" | "subtle";
  className?: string;
}

export function PWAInstallButton({
  label = "Install App",
  variant = "subtle",
  className = "",
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === "primary"
      ? `inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#FB923C] via-[#F97316] to-[#EA580C] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer ${className}`
      : `inline-flex items-center justify-center gap-2 rounded-md border border-[#27272A] bg-[#111114] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] hover:border-[#F97316]/60 hover:bg-[#18181B] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${className}`;

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={buttonClasses}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={buttonClasses}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl bg-[#111114] border border-[#27272A] p-6 text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#FAFAFA]">
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#A1A1AA] list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <span className="text-[#FAFAFA] font-medium">Share</span> button in Safari.
                </li>
                <li>
                  Scroll down and tap{" "}
                  <span className="text-[#FAFAFA] font-medium">Add to Home Screen</span>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full h-11 rounded-lg bg-[#18181B] border border-[#27272A] text-sm font-medium text-[#FAFAFA] hover:border-[#F97316]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#18181B] border border-[#F59E0B]/50 px-3.5 py-2 text-xs font-medium text-[#FCD34D]"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached interface active</span>
    </div>
  );
}
