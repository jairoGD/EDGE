@echo off
setlocal EnableExtensions

set "EDGE_GRADLE_VERSION=9.5.0"
set "EDGE_GRADLE_SHA256=553c78f50dafcd54d65b9a444649057857469edf836431389695608536d6b746"
set "EDGE_GRADLE_URL=https://services.gradle.org/distributions/gradle-%EDGE_GRADLE_VERSION%-bin.zip"

if defined LOCALAPPDATA (
    set "EDGE_GRADLE_CACHE=%LOCALAPPDATA%\EDGE\android-toolchain"
) else (
    set "EDGE_GRADLE_CACHE=%TEMP%\EDGE\android-toolchain"
)

set "EDGE_GRADLE_HOME=%EDGE_GRADLE_CACHE%\gradle-%EDGE_GRADLE_VERSION%"
set "EDGE_GRADLE_ZIP=%EDGE_GRADLE_CACHE%\gradle-%EDGE_GRADLE_VERSION%-bin.zip"
set "EDGE_GRADLE_CMD=%EDGE_GRADLE_HOME%\bin\gradle.bat"

if exist "%EDGE_GRADLE_CMD%" goto run_gradle

echo [EDGE Android] Preparing Gradle %EDGE_GRADLE_VERSION%...
if not exist "%EDGE_GRADLE_CACHE%" mkdir "%EDGE_GRADLE_CACHE%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$zip='%EDGE_GRADLE_ZIP%';" ^
  "$expected='%EDGE_GRADLE_SHA256%';" ^
  "if (-not (Test-Path -LiteralPath $zip)) { Invoke-WebRequest -UseBasicParsing -Uri '%EDGE_GRADLE_URL%' -OutFile $zip };" ^
  "$stream=[System.IO.File]::OpenRead($zip);" ^
  "try { $sha=[System.Security.Cryptography.SHA256]::Create(); try { $bytes=$sha.ComputeHash($stream); $actual=[System.BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() } } finally { $stream.Dispose() };" ^
  "if ($actual -ne $expected) { Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue; throw ('Gradle checksum mismatch. Expected ' + $expected + ', got ' + $actual) };" ^
  "$destination='%EDGE_GRADLE_CACHE%';" ^
  "Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "[System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $destination)"

if errorlevel 1 (
    echo [EDGE Android] Failed to download or verify Gradle.
    exit /b 1
)

:run_gradle
if not exist "%EDGE_GRADLE_CMD%" (
    echo [EDGE Android] Gradle executable was not found after extraction.
    exit /b 1
)

call "%EDGE_GRADLE_CMD%" %*
exit /b %errorlevel%
