import { useMemo, useState } from "react";
import { Check, Copy, Download, FolderArchive, Search } from "lucide-react";
import {
  downloadMonorepoZip,
  MONOREPO_FILES,
  ModuleGroup,
} from "../data/monorepoFiles";

const GROUP_LABELS: { id: "all" | ModuleGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "automation", label: "Installers & CI" },
  { id: "desktop-rust", label: "Desktop Rust" },
  { id: "desktop-ui", label: "Desktop UI" },
  { id: "android", label: "Android Kotlin" },
];

export function SourceExplorerView() {
  const [group, setGroup] = useState<"all" | ModuleGroup>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(MONOREPO_FILES[0].id);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MONOREPO_FILES.filter((f) => {
      if (group !== "all" && f.group !== group) return false;
      if (!q) return true;
      return (
        f.path.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q)
      );
    });
  }, [group, query]);

  const activeFile =
    filteredFiles.find((f) => f.id === selectedId) ??
    filteredFiles[0] ??
    MONOREPO_FILES[0];

  const lines = useMemo(() => activeFile.content.split("\n"), [activeFile]);

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard restricted
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() ?? "source.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      await downloadMonorepoZip("rustifyAudio-complete.zip");
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-[#FAFAFA]">
            Monorepo Source & Build Automation
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Complete Desktop Rust/Tauri v2, Native Kotlin Android, GitHub Actions workflow, and 1-click local scripts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={zipping}
          className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-[#09090B] rounded-md hover:brightness-110 transition-all whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
        >
          <FolderArchive className="w-4 h-4" />
          <span>{zipping ? "Packaging..." : "Download Complete Package (.zip)"}</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden min-h-[600px]">
        {/* Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#27272A] flex flex-col">
          <div className="p-4 border-b border-[#27272A] space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter files..."
                aria-label="Filter monorepo files"
                className="w-full h-9 pl-8 pr-3 bg-[#09090B] border border-[#27272A] rounded-md text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div className="flex flex-wrap gap-1 p-1 bg-[#09090B] border border-[#27272A] rounded-md">
              {GROUP_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGroup(item.id)}
                  className={`flex-1 min-w-[82px] py-1.5 px-2 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
                    group === item.id
                      ? "bg-[#18181B] text-[#FAFAFA]"
                      : "text-[#71717A] hover:text-[#FAFAFA]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#1F1F23] overflow-y-auto max-h-[540px]">
            {filteredFiles.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-[#A1A1AA]">No matching source files.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setGroup("all");
                  }}
                  className="text-xs text-[#FB923C] hover:underline"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              filteredFiles.map((file) => {
                const isSelected = file.id === activeFile.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedId(file.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected
                        ? "bg-[#18181B] text-[#FAFAFA]"
                        : "text-[#A1A1AA] hover:bg-[#151519] hover:text-[#FAFAFA]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-mono truncate ${
                          isSelected ? "text-[#FB923C]" : "text-[#FAFAFA]"
                        }`}
                      >
                        {file.label}
                      </span>
                      <span className="text-[11px] font-mono text-[#71717A] shrink-0">
                        {file.language}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-[#71717A] truncate">
                      {file.path}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Code Viewport */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col min-w-0">
          <div className="px-5 py-4 border-b border-[#27272A] flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 text-xs font-mono text-[#FAFAFA] truncate">
                <span className="truncate">{activeFile.path}</span>
                <span aria-hidden="true" className="text-[#3F3F46]">
                  ·
                </span>
                <span className="tabular-nums text-[#A1A1AA] shrink-0">
                  {lines.length} lines
                </span>
              </div>
              <p className="mt-1 text-xs text-[#A1A1AA]">{activeFile.summary}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFile}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#09090B] border border-[#27272A] rounded-md text-[#FAFAFA] hover:border-[#F97316] transition-colors whitespace-nowrap"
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
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#09090B] border border-[#27272A] rounded-md text-[#FAFAFA] hover:border-[#F97316] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save File</span>
              </button>
            </div>
          </div>

          <div className="flex-1 bg-[#09090B] overflow-auto max-h-[600px] p-4">
            <table className="w-full border-collapse font-mono text-xs leading-6">
              <tbody>
                {lines.map((line, i) => (
                  <tr key={i} className="hover:bg-[#111114]">
                    <td className="select-none pr-4 text-right text-[#52525B] tabular-nums w-10 align-top">
                      {i + 1}
                    </td>
                    <td className="whitespace-pre text-[#E4E4E7]">{line || " "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
