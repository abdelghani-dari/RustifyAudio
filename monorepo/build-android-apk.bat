@echo off
setlocal
title rustifyAudio - Android APK Builder
echo ===================================================
echo   rustifyAudio - Android APK Builder (Kotlin)
echo ===================================================
echo.

where gradle >nul 2>nul
if errorlevel 1 (
    echo [Tip] You do not need Android Studio installed to get the APK!
    echo Upload this folder to GitHub and click "Actions -> Run workflow"
    echo to download a ready-to-install rustifyAudio-android.apk in ~3 minutes.
    echo.
    echo To build locally instead, install JDK 17 + Gradle + Android SDK:
    echo   winget install EclipseAdoptium.Temurin.17.JDK Gradle.Gradle
    pause
    exit /b 1
)

cd /d "%~dp0android"
echo Building signed Android release APK...
call gradle assembleRelease
if errorlevel 1 (
    echo Android build failed. Verify ANDROID_HOME is set to your Android SDK path.
    pause
    exit /b 1
)

set APK_PATH=%~dp0android\app\build\outputs\apk\release\app-release.apk
echo.
echo APK built successfully:
echo   %APK_PATH%

where adb >nul 2>nul
if not errorlevel 1 (
    echo.
    echo Attempting direct USB install via adb...
    adb install -r "%APK_PATH%"
)

explorer "%~dp0android\app\build\outputs\apk\release"
pause
