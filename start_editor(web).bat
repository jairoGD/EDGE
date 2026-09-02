@echo off
setlocal
cd /d "%~dp0"

set "ENGINE_BASE_URL=http://127.0.0.1:8080"
set "ENGINE_URL=%ENGINE_BASE_URL%/?v=%RANDOM%%RANDOM%"
set "HEALTH_URL=%ENGINE_BASE_URL%/api/health"
set "EDGE_PYTHON=%~dp0vendor\python\win-x64\python.exe"
set "EDGE_TRANSCRYPT_PYTHON=%EDGE_PYTHON%"
set "PYTHONNOUSERSITE=1"
set "PYTHONUNBUFFERED=1"
set "PYTHONUTF8=1"

echo Starting EDGE (Easy Design Game Engine) in browser mode...

call :ensurePythonRuntime
if %errorlevel% neq 0 (
    echo.
    echo ERROR: The bundled Python/Transcrypt runtime could not be prepared.
    echo The versioned runtime archive may be missing or damaged.
    pause
    exit /b 1
)

call :stopServerOnPort
call :startServer
if %errorlevel% neq 0 (
    echo.
    echo ERROR: The bundled Python/Transcrypt runtime could not be started.
    pause
    exit /b 1
)

call :waitForServer
if %errorlevel% neq 0 (
    echo.
    echo ERROR: Server did not respond in time at %HEALTH_URL%
    echo Check the "EDGE Server" window for details.
    pause
    exit /b 1
)

start "" "%ENGINE_URL%"
echo Browser opened at %ENGINE_URL%
exit /b 0

:ensurePythonRuntime
if exist "%EDGE_PYTHON%" exit /b 0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-python-runtime.ps1"
if not %errorlevel%==0 exit /b 1
if not exist "%EDGE_PYTHON%" exit /b 1
exit /b 0

:stopServerOnPort
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8080 .*LISTENING"') do (
    taskkill /PID %%p /F >nul 2>&1
)
exit /b 0

:startServer
if not exist "%EDGE_PYTHON%" exit /b 1
start "EDGE Server" /D "%~dp0" cmd /k ""%EDGE_PYTHON%" server.py"
exit /b 0

:waitForServer
set /a tries=0
:waitLoop
call :checkHealth
if %errorlevel%==0 exit /b 0

set /a tries+=1
if %tries% geq 40 exit /b 1

timeout /t 1 /nobreak >nul
goto waitLoop

:checkHealth
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%HEALTH_URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
exit /b %errorlevel%
