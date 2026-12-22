@echo off
setlocal
title rustifyAudio - 1-Click Windows 11 Builder
echo ===================================================
echo   rustifyAudio - Windows 11 Desktop Builder
echo ===================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [Missing] Node.js 20+ not found. Install it once with:
    echo   winget install OpenJS.NodeJS.LTS
    pause
    exit /b 1
)

where cargo >nul 2>nul
if errorlevel 1 (
    echo [Missing] Rust toolchain not found. Install it once with:
    echo   winget install Rustlang.Rustup
    pause
    exit /b 1
)

echo [1/4] Allowing UDP port 48720 in Windows Defender Firewall...
netsh advfirewall firewall show rule name="rustifyAudio UDP" >nul 2>nul
if errorlevel 1 (
    powershell -Command "Start-Process netsh -ArgumentList 'advfirewall firewall add rule name=\"rustifyAudio UDP\" dir=in action=allow protocol=UDP localport=48720' -Verb RunAs -Wait"
)

echo [2/4] Installing desktop frontend packages...
cd /d "%~dp0desktop"
call npm install
if errorlevel 1 (
    echo Build failed during npm install.
    pause
    exit /b 1
)

echo [3/4] Generating Windows icon from vector logo...
call npx tauri icon src-tauri\icons\icon.svg

echo [4/4] Building standalone Windows 11 .exe installer...
call npx tauri build
if errorlevel 1 (
    echo Build failed during cargo tauri build.
    pause
    exit /b 1
)

echo.
echo Done! Opening the folder containing your Windows installer (.exe)...
explorer "%~dp0desktop\src-tauri\target\release\bundle\nsis"
pause
