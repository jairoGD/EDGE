@echo off
setlocal
cd /d "%~dp0" || exit /b 1

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-editor.ps1"
set "BUILD_EXIT_CODE=%errorlevel%"
if not "%BUILD_EXIT_CODE%"=="0" (
    echo Press any key to close.
    pause >nul
)
exit /b %BUILD_EXIT_CODE%
