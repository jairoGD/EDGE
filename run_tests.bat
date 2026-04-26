@echo off
setlocal

REM Always run from this script's directory (project root).
cd /d "%~dp0"

set "MODE=%~1"
set "PAUSE_AT_END=1"
if /I "%~1"=="nopause" (
    set "MODE="
    set "PAUSE_AT_END=0"
)
if /I "%~2"=="nopause" set "PAUSE_AT_END=0"

if /I "%MODE%"=="watch" (
    echo [Tests] Running in watch mode...
    cmd /c npm run test:watch
    set "EXIT_CODE=%errorlevel%"
    if "%PAUSE_AT_END%"=="1" (
        echo.
        echo [Tests] Watch mode finished with code %EXIT_CODE%.
        pause
    )
    exit /b %EXIT_CODE%
)

set "LOG_FILE=tests\last-test-run.log"
echo [Tests] Running test suite...
echo [Tests] Saving log to "%LOG_FILE%"
cmd /c npm test > "%LOG_FILE%" 2>&1
set "EXIT_CODE=%errorlevel%"

echo.
type "%LOG_FILE%"
echo.

if "%EXIT_CODE%"=="0" (
    echo [Tests] SUCCESS: all tests passed.
) else (
    echo [Tests] FAILED: one or more tests failed. Exit code: %EXIT_CODE%
    echo [Tests] Check "%LOG_FILE%" for details.
)

if "%PAUSE_AT_END%"=="1" (
    echo.
    pause
)

exit /b %EXIT_CODE%
