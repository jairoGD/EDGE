@echo off
setlocal
cd /d "%~dp0"

echo Starting EDGE (Easy Design Game Engine) in Electron...

set "EDGE_PYTHON=%~dp0vendor\python\win-x64\python.exe"
set "LOCAL_ELECTRON_ABS=%~dp0node_modules\electron\dist\electron.exe"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-python-runtime.ps1"
if errorlevel 1 goto :runtimeMissing
if not exist "%EDGE_PYTHON%" goto :runtimeMissing

"%EDGE_PYTHON%" "%~dp0engine\editor\electron_runtime.py"
if errorlevel 1 goto :electronMissing

"%LOCAL_ELECTRON_ABS%" .
set "EDGE_EXIT_CODE=%errorlevel%"
if not "%EDGE_EXIT_CODE%"=="0" pause
exit /b %EDGE_EXIT_CODE%

:electronMissing
echo.
echo ERROR: The Electron runtime could not be prepared.
echo Check the error above and retry. Downloading Electron requires internet access.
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


