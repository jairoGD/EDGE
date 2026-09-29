param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$PythonVersion = '3.12.10'
$PythonArchiveSha256 = '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3'
$PipVersion = '25.2'
$PipWheelSha256 = '6d67a2b4e7f14d8b31b8b52648866fa717f45a1eb70e83002f4331d07e953717'
$TranscryptVersion = '3.9.5'
$RuntimeRevision = 1
$BundledRuntimeArchiveSha256 = 'b116d03d0f2b80c6cffbc71fc2a7f5d4b6c62da0e171ec1a9241e239c9ab06fa'

$RepositoryRoot = Split-Path -Parent $PSScriptRoot
$RuntimeParent = Join-Path $RepositoryRoot 'vendor\python'
$RuntimeRoot = Join-Path $RuntimeParent 'win-x64'
$PythonExecutable = Join-Path $RuntimeRoot 'python.exe'
$RuntimeMarker = Join-Path $RuntimeRoot '.edge-python-runtime.json'
$BundledRuntimeArchive = Join-Path $RuntimeParent 'edge-python-runtime-win-x64.zip'
$RequirementsFile = Join-Path $RepositoryRoot 'requirements-editor.txt'

function Get-Sha256 {
    param([Parameter(Mandatory = $true)][string]$Path)

    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $sha256 = [System.Security.Cryptography.SHA256]::Create()
        try {
            return ([System.BitConverter]::ToString($sha256.ComputeHash($stream))).Replace('-', '').ToLowerInvariant()
        } finally {
            $sha256.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
}

$RequirementsSha256 = Get-Sha256 -Path $RequirementsFile

function Test-RuntimeReady {
    param(
        [string]$Root = $RuntimeRoot,
        [switch]$IgnoreForce
    )

    $pythonAtRoot = Join-Path $Root 'python.exe'
    $markerAtRoot = Join-Path $Root '.edge-python-runtime.json'
    if (($Force -and !$IgnoreForce) -or !(Test-Path -LiteralPath $pythonAtRoot) -or !(Test-Path -LiteralPath $markerAtRoot)) {
        return $false
    }

    try {
        $marker = Get-Content -Raw -LiteralPath $markerAtRoot | ConvertFrom-Json
        if ($marker.pythonVersion -ne $PythonVersion -or
            $marker.pipVersion -ne $PipVersion -or
            $marker.transcryptVersion -ne $TranscryptVersion -or
            $marker.requirementsSha256 -ne $RequirementsSha256 -or
            $marker.runtimeRevision -ne $RuntimeRevision) {
            return $false
        }

        & $pythonAtRoot -c "import transcrypt; import sys; assert sys.version_info[:2] == (3, 12)" 2>$null
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}

function Remove-CheckedDirectory {
    param([Parameter(Mandatory = $true)][string]$Path)

    $resolvedParent = [System.IO.Path]::GetFullPath($RuntimeParent).TrimEnd('\')
    $resolvedTarget = [System.IO.Path]::GetFullPath($Path).TrimEnd('\')
    if (!$resolvedTarget.StartsWith($resolvedParent + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to remove a directory outside $resolvedParent."
    }
    if (Test-Path -LiteralPath $resolvedTarget) {
        Remove-Item -LiteralPath $resolvedTarget -Recurse -Force
    }
}

function Test-RuntimeInUse {
    if (!(Test-Path -LiteralPath $PythonExecutable)) {
        return $false
    }

    $expectedPath = [System.IO.Path]::GetFullPath($PythonExecutable)
    foreach ($process in [System.Diagnostics.Process]::GetProcessesByName('python')) {
        try {
            if ([System.IO.Path]::GetFullPath($process.MainModule.FileName).Equals($expectedPath, [System.StringComparison]::OrdinalIgnoreCase)) {
                return $true
            }
        } catch {
            # Processes owned by another account may not expose MainModule.
        } finally {
            $process.Dispose()
        }
    }
    return $false
}

if ($env:OS -ne 'Windows_NT') {
    throw 'The bundled EDGE Python runtime currently targets Windows x64.'
}

if (Test-RuntimeReady -Root $RuntimeRoot) {
    Write-Output "EDGE Python runtime is ready: $PythonExecutable"
    exit 0
}

if (!(Test-Path -LiteralPath $RequirementsFile)) {
    throw "Requirements file not found: $RequirementsFile"
}

$StagingRoot = Join-Path $RuntimeParent (".win-x64-staging-" + [guid]::NewGuid().ToString('N'))

try {
    New-Item -ItemType Directory -Path $RuntimeParent -Force | Out-Null
    New-Item -ItemType Directory -Path $StagingRoot -Force | Out-Null

    if (Test-Path -LiteralPath $BundledRuntimeArchive) {
        Write-Output 'Restoring the versioned EDGE Python/Transcrypt runtime from the repository...'
        $archiveHash = Get-Sha256 -Path $BundledRuntimeArchive
        if ($archiveHash -ne $BundledRuntimeArchiveSha256) {
            throw "Bundled runtime hash verification failed. Expected $BundledRuntimeArchiveSha256, received $archiveHash."
        }
        Expand-Archive -LiteralPath $BundledRuntimeArchive -DestinationPath $StagingRoot -Force
        if (!(Test-RuntimeReady -Root $StagingRoot -IgnoreForce)) {
            throw 'The bundled EDGE Python/Transcrypt runtime did not pass validation.'
        }
    } else {
        throw "Bundled runtime archive not found: $BundledRuntimeArchive. Download the complete repository, including vendor/python/edge-python-runtime-win-x64.zip."
    }

    if (Test-RuntimeInUse) {
        throw 'The EDGE Python runtime is currently in use. Close the editor/server before forcing a runtime replacement.'
    }
    Remove-CheckedDirectory -Path $RuntimeRoot
    Move-Item -LiteralPath $StagingRoot -Destination $RuntimeRoot
    Write-Output "EDGE Python runtime prepared at $RuntimeRoot"
} finally {
    if (Test-Path -LiteralPath $StagingRoot) {
        Remove-CheckedDirectory -Path $StagingRoot
    }
}
