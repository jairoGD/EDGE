@echo off
setlocal
cd /d "%~dp0"

echo Starting EDGE (Easy Design Game Engine) in Electron...

set "LOCAL_ELECTRON=node_modules\electron\dist\electron.exe"
set "LOCAL_ELECTRON_ABS=%~dp0node_modules\electron\dist\electron.exe"
set "EDGE_PYTHON=%~dp0vendor\python\win-x64\python.exe"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-python-runtime.ps1"
if errorlevel 1 goto :runtimeMissing
if not exist "%EDGE_PYTHON%" goto :runtimeMissing

if exist "%LOCAL_ELECTRON%" (
    start "" /D "%~dp0" "%LOCAL_ELECTRON_ABS%" .
    exit /b 0
)

where npm >nul 2>&1
if %errorlevel%==0 (
    call npm run electron
    exit /b %errorlevel%
)

echo.
echo ERROR: Electron local not found and npm is unavailable.
echo This usually means Node.js was removed after formatting the PC.
echo.
echo Fix options:
echo 1. Restore project dependencies with: npm install
echo 2. Or install/reinstall Node.js so npm works again
echo.
pause
exit /b 1

:runtimeMissing
echo.
echo ERROR: The bundled Python/Transcrypt runtime could not be prepared.
echo The versioned runtime archive may be missing or damaged.
echo.
pause
exit /b 1


