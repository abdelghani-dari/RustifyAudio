import JSZip from "jszip";

import workflowYml from "../../monorepo/.github/workflows/build-releases.yml?raw";
import installWinBat from "../../monorepo/install-windows.bat?raw";
import buildAndroidBat from "../../monorepo/build-android-apk.bat?raw";
import readmeMd from "../../monorepo/README.md?raw";

import cargoToml from "../../monorepo/desktop/src-tauri/Cargo.toml?raw";
import buildRs from "../../monorepo/desktop/src-tauri/build.rs?raw";
import tauriConf from "../../monorepo/desktop/src-tauri/tauri.conf.json?raw";
import tauriCap from "../../monorepo/desktop/src-tauri/capabilities/default.json?raw";
import desktopIconSvg from "../../monorepo/desktop/src-tauri/icons/icon.svg?raw";
import protocolRs from "../../monorepo/desktop/src-tauri/src/protocol.rs?raw";
import audioRs from "../../monorepo/desktop/src-tauri/src/audio.rs?raw";
import networkRs from "../../monorepo/desktop/src-tauri/src/network.rs?raw";
import updaterRs from "../../monorepo/desktop/src-tauri/src/updater.rs?raw";
import libRs from "../../monorepo/desktop/src-tauri/src/lib.rs?raw";
import mainRs from "../../monorepo/desktop/src-tauri/src/main.rs?raw";
import desktopPkg from "../../monorepo/desktop/package.json?raw";
import desktopHtml from "../../monorepo/desktop/index.html?raw";
import desktopVite from "../../monorepo/desktop/vite.config.ts?raw";
import desktopTsconfig from "../../monorepo/desktop/tsconfig.json?raw";
import desktopMainTsx from "../../monorepo/desktop/src/main.tsx?raw";
import desktopCss from "../../monorepo/desktop/src/index.css?raw";
import desktopAppTsx from "../../monorepo/desktop/src/App.tsx?raw";

import androidRootGradle from "../../monorepo/android/build.gradle.kts?raw";
import androidProps from "../../monorepo/android/gradle.properties?raw";
import androidSettings from "../../monorepo/android/settings.gradle.kts?raw";
import androidGradle from "../../monorepo/android/app/build.gradle.kts?raw";
import androidProguard from "../../monorepo/android/app/proguard-rules.pro?raw";
import androidManifest from "../../monorepo/android/app/src/main/AndroidManifest.xml?raw";
import androidFilePaths from "../../monorepo/android/app/src/main/res/xml/file_paths.xml?raw";
import androidStrings from "../../monorepo/android/app/src/main/res/values/strings.xml?raw";
import androidIconXml from "../../monorepo/android/app/src/main/res/drawable/ic_launcher_foreground.xml?raw";
import androidBrandLogoXml from "../../monorepo/android/app/src/main/res/drawable/ic_brand_logo.xml?raw";
import packetBuilderKt from "../../monorepo/android/app/src/main/java/local/rustifyaudio/android/PacketBuilder.kt?raw";
import qrScannerKt from "../../monorepo/android/app/src/main/java/local/rustifyaudio/android/QrScannerActivity.kt?raw";
import audioServiceKt from "../../monorepo/android/app/src/main/java/local/rustifyaudio/android/AudioBridgeService.kt?raw";
import appUpdaterKt from "../../monorepo/android/app/src/main/java/local/rustifyaudio/android/AppUpdater.kt?raw";
import mainActivityKt from "../../monorepo/android/app/src/main/java/local/rustifyaudio/android/MainActivity.kt?raw";

export type ModuleGroup = "automation" | "desktop-rust" | "desktop-ui" | "android";

export interface MonorepoFile {
  id: string;
  path: string;
  label: string;
  group: ModuleGroup;
  language: string;
  summary: string;
  content: string;
}

export const MONOREPO_FILES: MonorepoFile[] = [
  {
    id: "gh-workflow",
    path: ".github/workflows/build-releases.yml",
    label: "build-releases.yml",
    group: "automation",
    language: "yaml",
    summary: "Automated GitHub Actions builder compiling signed Windows .exe and Android .apk directly into Releases.",
    content: workflowYml,
  },
  {
    id: "install-win-bat",
    path: "install-windows.bat",
    label: "install-windows.bat",
    group: "automation",
    language: "batch",
    summary: "Double-click Windows script that opens UDP 48720 in Firewall, generates icons, and builds the .exe installer.",
    content: installWinBat,
  },
  {
    id: "build-android-bat",
    path: "build-android-apk.bat",
    label: "build-android-apk.bat",
    group: "automation",
    language: "batch",
    summary: "1-click local Android APK builder with automatic USB adb install if your phone is plugged in.",
    content: buildAndroidBat,
  },
  {
    id: "readme-md",
    path: "README.md",
    label: "README.md",
    group: "automation",
    language: "markdown",
    summary: "Quickstart guide for both GitHub Releases cloud builds and local Windows/Android scripts.",
    content: readmeMd,
  },
  {
    id: "cargo-toml",
    path: "desktop/src-tauri/Cargo.toml",
    label: "Cargo.toml",
    group: "desktop-rust",
    language: "toml",
    summary: "Lightweight Rust dependencies (cpal, ringbuf, qrcode, local-ip-address, tauri v2) and release LTO profile.",
    content: cargoToml,
  },
  {
    id: "protocol-rs",
    path: "desktop/src-tauri/src/protocol.rs",
    label: "src/protocol.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Zero-copy 20-byte big-endian UDP packet header parser, FNV-1a token hash, and lock-free atomic state.",
    content: protocolRs,
  },
  {
    id: "audio-rs",
    path: "desktop/src-tauri/src/audio.rs",
    label: "src/audio.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Zero-allocation cpal WASAPI playback stream draining the lock-free ringbuf consumer with jitter watermark and drift trim.",
    content: audioRs,
  },
  {
    id: "network-rs",
    path: "desktop/src-tauri/src/network.rs",
    label: "src/network.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Dedicated OS thread UDP receiver using stack buffers, out-of-order rejection, packet-loss concealment, and RFC 3550 jitter.",
    content: networkRs,
  },
  {
    id: "updater-rs",
    path: "desktop/src-tauri/src/updater.rs",
    label: "src/updater.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "HTTPS-only GitHub Releases checker with SHA-256 verification and in-app per-user installer launch.",
    content: updaterRs,
  },
  {
    id: "lib-rs",
    path: "desktop/src-tauri/src/lib.rs",
    label: "src/lib.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Tauri v2 IPC commands exposing QR SVG/JSON, WASAPI devices, 40ms/50% defaults, volume/mute, live stats, and in-app updates.",
    content: libRs,
  },
  {
    id: "main-rs",
    path: "desktop/src-tauri/src/main.rs",
    label: "src/main.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Windows release subsystem entry point invoking rustify_audio_lib::run().",
    content: mainRs,
  },
  {
    id: "tauri-conf",
    path: "desktop/src-tauri/tauri.conf.json",
    label: "tauri.conf.json",
    group: "desktop-rust",
    language: "json",
    summary: "Tauri v2 window sizing, WebView2 bootstrapper config, and local-only CSP.",
    content: tauriConf,
  },
  {
    id: "build-rs",
    path: "desktop/src-tauri/build.rs",
    label: "build.rs",
    group: "desktop-rust",
    language: "rust",
    summary: "Tauri v2 build script.",
    content: buildRs,
  },
  {
    id: "tauri-cap",
    path: "desktop/src-tauri/capabilities/default.json",
    label: "capabilities/default.json",
    group: "desktop-rust",
    language: "json",
    summary: "Minimal Tauri v2 window capability granting core IPC access only.",
    content: tauriCap,
  },
  {
    id: "desktop-icon",
    path: "desktop/src-tauri/icons/icon.svg",
    label: "icons/icon.svg",
    group: "desktop-rust",
    language: "svg",
    summary: "Bespoke Rust-orange gradient vector emblem converted automatically to Windows .ico/.png during build.",
    content: desktopIconSvg,
  },
  {
    id: "desktop-app",
    path: "desktop/src/App.tsx",
    label: "src/App.tsx",
    group: "desktop-ui",
    language: "tsx",
    summary: "Minimalist dark React + TypeScript + Tailwind desktop UI wired directly to Tauri v2 invoke commands.",
    content: desktopAppTsx,
  },
  {
    id: "desktop-main",
    path: "desktop/src/main.tsx",
    label: "src/main.tsx",
    group: "desktop-ui",
    language: "tsx",
    summary: "React 19 mount entry for desktop WebView2.",
    content: desktopMainTsx,
  },
  {
    id: "desktop-css",
    path: "desktop/src/index.css",
    label: "src/index.css",
    group: "desktop-ui",
    language: "css",
    summary: "Tailwind v4 obsidian desktop stylesheet.",
    content: desktopCss,
  },
  {
    id: "desktop-html",
    path: "desktop/index.html",
    label: "index.html",
    group: "desktop-ui",
    language: "html",
    summary: "Desktop WebView2 HTML shell.",
    content: desktopHtml,
  },
  {
    id: "desktop-vite",
    path: "desktop/vite.config.ts",
    label: "vite.config.ts",
    group: "desktop-ui",
    language: "ts",
    summary: "Vite 6 + Tailwind v4 configuration pinned to port 1420 for Tauri v2.",
    content: desktopVite,
  },
  {
    id: "desktop-tsconfig",
    path: "desktop/tsconfig.json",
    label: "tsconfig.json",
    group: "desktop-ui",
    language: "json",
    summary: "Strict TypeScript configuration for desktop build.",
    content: desktopTsconfig,
  },
  {
    id: "desktop-pkg",
    path: "desktop/package.json",
    label: "package.json",
    group: "desktop-ui",
    language: "json",
    summary: "Minimal Tauri v2 + React + Tailwind v4 frontend manifest.",
    content: desktopPkg,
  },
  {
    id: "android-service",
    path: "android/app/src/main/java/local/rustifyaudio/android/AudioBridgeService.kt",
    label: "AudioBridgeService.kt",
    group: "android",
    language: "kotlin",
    summary: "Foreground service streaming 5 ms 48 kHz PCM frames via AudioPlaybackCapture or AudioRecord over UDP with DSCP EF.",
    content: audioServiceKt,
  },
  {
    id: "android-packet",
    path: "android/app/src/main/java/local/rustifyaudio/android/PacketBuilder.kt",
    label: "PacketBuilder.kt",
    group: "android",
    language: "kotlin",
    summary: "Exact 20-byte binary packet header writer and QR JSON parser matching Rust byte-for-byte.",
    content: packetBuilderKt,
  },
  {
    id: "android-scanner",
    path: "android/app/src/main/java/local/rustifyaudio/android/QrScannerActivity.kt",
    label: "QrScannerActivity.kt",
    group: "android",
    language: "kotlin",
    summary: "Lightweight CameraX + ZXing Core QR scanner linking immediately upon valid desktop QR decode.",
    content: qrScannerKt,
  },
  {
    id: "android-updater",
    path: "android/app/src/main/java/local/rustifyaudio/android/AppUpdater.kt",
    label: "AppUpdater.kt",
    group: "android",
    language: "kotlin",
    summary: "Zero-dependency HTTPS GitHub Releases updater with SHA-256 verification and scoped FileProvider install.",
    content: appUpdaterKt,
  },
  {
    id: "android-main",
    path: "android/app/src/main/java/local/rustifyaudio/android/MainActivity.kt",
    label: "MainActivity.kt",
    group: "android",
    language: "kotlin",
    summary: "Minimalist dark Android launcher with vector logo, rounded icon buttons, System/Mic switch, and floating updater.",
    content: mainActivityKt,
  },
  {
    id: "android-manifest",
    path: "android/app/src/main/AndroidManifest.xml",
    label: "AndroidManifest.xml",
    group: "android",
    language: "xml",
    summary: "Hardened manifest with usesCleartextTraffic=false, allowBackup=false, and scoped FileProvider.",
    content: androidManifest,
  },
  {
    id: "android-file-paths",
    path: "android/app/src/main/res/xml/file_paths.xml",
    label: "xml/file_paths.xml",
    group: "android",
    language: "xml",
    summary: "Strict cache-only FileProvider path configuration for in-app updates.",
    content: androidFilePaths,
  },
  {
    id: "android-brand-logo",
    path: "android/app/src/main/res/drawable/ic_brand_logo.xml",
    label: "ic_brand_logo.xml",
    group: "android",
    language: "xml",
    summary: "Embedded Rust-orange gradient vector logo rendered inside the mobile app.",
    content: androidBrandLogoXml,
  },
  {
    id: "android-icon",
    path: "android/app/src/main/res/drawable/ic_launcher_foreground.xml",
    label: "ic_launcher_foreground.xml",
    group: "android",
    language: "xml",
    summary: "Matching Rust-orange vector launcher icon for Android.",
    content: androidIconXml,
  },
  {
    id: "android-strings",
    path: "android/app/src/main/res/values/strings.xml",
    label: "strings.xml",
    group: "android",
    language: "xml",
    summary: "Android app name resource.",
    content: androidStrings,
  },
  {
    id: "android-gradle",
    path: "android/app/build.gradle.kts",
    label: "app/build.gradle.kts",
    group: "android",
    language: "kotlin",
    summary: "Android app Gradle config (minSdk 29, CameraX, ZXing Core, R8 shrinking, automatic APK signing).",
    content: androidGradle,
  },
  {
    id: "android-root-gradle",
    path: "android/build.gradle.kts",
    label: "android/build.gradle.kts",
    group: "android",
    language: "kotlin",
    summary: "Root Android Gradle plugin declarations.",
    content: androidRootGradle,
  },
  {
    id: "android-props",
    path: "android/gradle.properties",
    label: "gradle.properties",
    group: "android",
    language: "properties",
    summary: "Gradle JVM and AndroidX build properties.",
    content: androidProps,
  },
  {
    id: "android-settings",
    path: "android/settings.gradle.kts",
    label: "settings.gradle.kts",
    group: "android",
    language: "kotlin",
    summary: "Android project settings and repositories.",
    content: androidSettings,
  },
  {
    id: "android-proguard",
    path: "android/app/proguard-rules.pro",
    label: "proguard-rules.pro",
    group: "android",
    language: "text",
    summary: "R8 keep rule for ZXing QR decoder.",
    content: androidProguard,
  },
];

export async function downloadMonorepoZip(filename = "rustifyAudio-complete.zip"): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder("rustifyAudio");
  if (root) {
    for (const file of MONOREPO_FILES) {
      root.file(file.path, file.content);
    }
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MONOREPO_TREE = `rustifyAudio/
├── README.md
├── install-windows.bat              # 1-click Windows 11 firewall + .exe builder
├── build-android-apk.bat            # 1-click Android APK builder + USB adb install
├── .github/workflows/
│   └── build-releases.yml           # Automatic cloud builder -> .exe + .apk Releases
├── desktop/
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── src/
│   │   ├── main.tsx
│   │   ├── index.css
│   │   └── App.tsx
│   └── src-tauri/
│       ├── Cargo.toml
│       ├── build.rs
│       ├── tauri.conf.json
│       ├── icons/icon.svg
│       ├── capabilities/default.json
│       └── src/
│           ├── main.rs
│           ├── lib.rs
│           ├── protocol.rs
│           ├── audio.rs
│           └── network.rs
└── android/
    ├── build.gradle.kts
    ├── gradle.properties
    ├── settings.gradle.kts
    └── app/
        ├── build.gradle.kts
        ├── proguard-rules.pro
        └── src/main/
            ├── AndroidManifest.xml
            ├── res/drawable/ic_launcher_foreground.xml
            ├── res/values/strings.xml
            └── java/local/rustifyaudio/android/
                ├── MainActivity.kt
                ├── QrScannerActivity.kt
                ├── AudioBridgeService.kt
                └── PacketBuilder.kt`;
