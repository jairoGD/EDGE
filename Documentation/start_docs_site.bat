@echo off
setlocal

cd /d "%~dp0\.."

echo Starting EDGE documentation site...

where npm >nul 2>&1
if errorlevel 1 (
    echo.
    echo ERROR: npm not found.
    echo Install Node.js/npm and try again.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\vitepress\bin\vitepress.js" (
    echo VitePress not found locally. Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo.
        echo ERROR: Failed to install dependencies.
        echo.
        pause
        exit /b 1
    )
)

set "HOST=127.0.0.1"
set "PORT=4173"
set "ROOT=%cd%"

echo Launching docs server at http://%HOST%:%PORT%/
start "EDGE Docs Server" cmd /k "cd /d ""%ROOT%"" && npm run docs:dev -- --host %HOST% --port %PORT%"

timeout /t 2 >nul
start "" "http://%HOST%:%PORT%/"

echo.
echo Docs server started. Keep the "EDGE Docs Server" window open.
exit /b 0
