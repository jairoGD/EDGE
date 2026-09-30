@echo off
setlocal
cd /d "%~dp0"

echo Starting EDGE (Easy Design Game Engine) in Electron...

set "EDGE_PYTHON=%~dp0vendor\python\win-x64\python.exe"
set "LOCAL_ELECTRON_ABS=%~dp0node_modules\electron\dist\electron.exe"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-python-runtime.ps1"
if errorlevel 1 goto :runtimeMissing
if not exist "%EDGE_PYTHON%" goto :runtimeMissing

if not exist "%LOCAL_ELECTRON_ABS%" (
    if not exist "%~dp0node_modules\electron\install.js" goto :dependenciesMissing
    where node >nul 2>&1
    if errorlevel 1 goto :dependenciesMissing
    echo Installing the missing Electron executable...
    set "electron_config_cache=%~dp0node_modules\.cache\electron"
    node "%~dp0node_modules\electron\install.js"
    if errorlevel 1 goto :electronMissing
    if not exist "%LOCAL_ELECTRON_ABS%" goto :electronMissing
)

"%LOCAL_ELECTRON_ABS%" .
set "EDGE_EXIT_CODE=%errorlevel%"
if not "%EDGE_EXIT_CODE%"=="0" pause
exit /b %EDGE_EXIT_CODE%

:dependenciesMissing
echo.
echo ERROR: Electron is not installed in node_modules, or Node.js is unavailable.
echo Run pnpm install or npm install, then start EDGE again.
echo.
pause
exit /b 1

:electronMissing
echo.
echo ERROR: The Electron executable could not be installed.
echo Check the error above, then run pnpm install or npm install and retry.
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


