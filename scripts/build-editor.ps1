$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Repository = Split-Path -Parent $PSScriptRoot
$Tools = Join-Path $Repository '.edge-build-tools'
$Project = Join-Path $Tools 'project'
$Output = Join-Path $Repository 'build'
$NodeVersion = '24.19.0'
$NodeArchiveHash = '57f71ab3652e797d84acddc79c81cc9ff1c6ddb2a1974cdb83f00fee9bff4c73'

function Assert-LocalDirectory([string]$Path) {
    $target = [System.IO.Path]::GetFullPath($Path)
    if (!$target.StartsWith($Repository + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw "Directory is outside the EDGE checkout: $target"
    }
    while ($target -ne $Repository) {
        $item = Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
        if ($item -and (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint))) {
            throw "Expected a local directory: $target"
        }
        $target = Split-Path -Parent $target
    }
}

function Remove-LocalDirectory([string]$Path) {
    Assert-LocalDirectory $Path
    if (Test-Path -LiteralPath $Path -PathType Container) {
        Remove-Item -LiteralPath $Path -Recurse -Force
    }
}

function Invoke-BuildCommand([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path -Leaf $Command) failed with exit code $LASTEXITCODE. See the output above."
    }
}

function Get-Sha256([string]$Path) {
    $sha256 = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($Path)
    try {
        return [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '')
    } finally {
        $stream.Dispose()
        $sha256.Dispose()
    }
}

function Get-NodeDirectory {
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($node) {
        $directory = Split-Path -Parent $node.Source
        if (Test-Path -LiteralPath (Join-Path $directory 'npm.cmd') -PathType Leaf) {
            $supported = & $node.Source --input-type=module -e "console.log(process.arch === 'x64' && typeof import.meta.dirname === 'string')"
            if ($LASTEXITCODE -eq 0 -and $supported -eq 'true') { return $directory }
        }
    }

    $name = "node-v$NodeVersion-win-x64"
    $directory = Join-Path $Tools $name
    Assert-LocalDirectory $directory
    if ((Test-Path -LiteralPath (Join-Path $directory 'node.exe') -PathType Leaf) -and
        (Test-Path -LiteralPath (Join-Path $directory 'node_modules\npm\bin\npm-cli.js') -PathType Leaf)) {
        return $directory
    }

    Write-Host "Downloading Node.js $NodeVersion with npm..."
    $staging = Join-Path $Tools ('node-staging-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $staging | Out-Null
    try {
        $archive = Join-Path $staging "$name.zip"
        Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$NodeVersion/$name.zip" -OutFile $archive
        if ((Get-Sha256 $archive) -ne $NodeArchiveHash) {
            throw 'SHA-256 verification failed for the Node.js archive.'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $staging
        Remove-LocalDirectory $directory
        Move-Item -LiteralPath (Join-Path $staging $name) -Destination $directory
    } finally {
        Remove-LocalDirectory $staging
    }
    return $directory
}

function Copy-BuildSource {
    foreach ($relative in @('scripts', 'electron', 'vendor\python', 'Documentation\types',
            'Documentation\site\docs\.vitepress\dist', 'engine')) {
        $source = Join-Path $Repository $relative
        $destination = Join-Path $Project $relative
        Assert-LocalDirectory $destination
        if (!(Test-Path -LiteralPath $source -PathType Container)) {
            Remove-LocalDirectory $destination
            continue
        }
        $exclusions = @('__pycache__')
        if ($relative -eq 'vendor\python') { $exclusions += @('win-x64', '.win-x64-staging-*') }
        & robocopy.exe $source $destination /MIR /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD @exclusions
        if ($LASTEXITCODE -ge 8) { throw "Could not copy build source: $source" }
    }
    foreach ($file in @('package.json', 'package-lock.json', 'index.html', 'game.html',
            'editor-main.js', 'editor-orchestrator.js', 'server.py', 'requirements-editor.txt')) {
        Copy-Item -LiteralPath (Join-Path $Repository $file) -Destination $Project -Force
    }
}

function Publish-Build([string]$StagedBuild) {
    foreach ($file in @('EDGE.exe', 'resources\app.asar', 'resources\python-runtime\python.exe')) {
        if (!(Test-Path -LiteralPath (Join-Path $StagedBuild $file) -PathType Leaf)) {
            throw "Incomplete editor build: $file is missing."
        }
    }

    $destination = Join-Path $Output 'win-unpacked'
    $previous = Join-Path $Tools ('previous-build-' + [guid]::NewGuid().ToString('N'))
    Assert-LocalDirectory $destination
    if (Test-Path -LiteralPath $destination -PathType Container) {
        Move-Item -LiteralPath $destination -Destination $previous
    }
    try {
        Move-Item -LiteralPath $StagedBuild -Destination $destination
    } catch {
        if (Test-Path -LiteralPath $previous -PathType Container) {
            Move-Item -LiteralPath $previous -Destination $destination
        }
        throw
    }
    Remove-LocalDirectory $previous
}

$buildLock = $null
try {
    Assert-LocalDirectory $Tools
    Assert-LocalDirectory $Project
    Assert-LocalDirectory $Output
    New-Item -ItemType Directory -Path $Output, $Project -Force | Out-Null
    $buildLock = [IO.FileStream]::new((Join-Path $Output '.edge-build.lock'), [IO.FileMode]::OpenOrCreate,
        [IO.FileAccess]::ReadWrite, [IO.FileShare]::None, 4096, [IO.FileOptions]::DeleteOnClose)

    $nodeDirectory = Get-NodeDirectory
    $npm = Join-Path $nodeDirectory 'npm.cmd'
    $env:Path = "$nodeDirectory;$env:Path"
    $env:NPM_CONFIG_CACHE = Join-Path $Tools 'npm-cache'
    $env:ELECTRON_BUILDER_CACHE = Join-Path $Tools 'electron-builder-cache'
    $env:EDGE_ELECTRON_ARCH = 'x64'

    Copy-BuildSource
    Push-Location -LiteralPath $Project
    try {
        $lockHash = (Get-Sha256 (Join-Path $Project 'package.json')) + ':' + (Get-Sha256 (Join-Path $Project 'package-lock.json'))
        $dependencyMarker = Join-Path $Project 'node_modules\.edge-build-lock'
        $installDependencies = !(Test-Path -LiteralPath $dependencyMarker -PathType Leaf) -or
            ([string](Get-Content -LiteralPath $dependencyMarker -Raw)).Trim() -ne $lockHash -or
            !(Test-Path -LiteralPath 'node_modules\.bin\electron-builder.cmd' -PathType Leaf) -or
            !(Test-Path -LiteralPath 'node_modules\@esbuild\win32-x64\esbuild.exe' -PathType Leaf)
        if (!$installDependencies) {
            & $npm ls --all --omit=optional --silent | Out-Null
            $installDependencies = $LASTEXITCODE -ne 0
        }
        if ($installDependencies) {
            Write-Host 'Installing build dependencies from package-lock.json...'
            # Electron is prepared below, and esbuild uses its Windows optional package.
            Invoke-BuildCommand $npm @('ci', '--include=dev', '--include=optional', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund')
            Set-Content -LiteralPath $dependencyMarker -Value $lockHash -Encoding Ascii
        }

        Invoke-BuildCommand $npm @('run', 'prepare:python')
        Invoke-BuildCommand (Join-Path $Project 'vendor\python\win-x64\python.exe') @('engine\editor\electron_runtime.py')
        Remove-LocalDirectory (Join-Path $Project 'build')
        Invoke-BuildCommand $npm @('run', 'build:editor', '--', '--config.electronDist=node_modules/electron/dist')
    } finally {
        Pop-Location
    }

    Publish-Build (Join-Path $Project 'build\win-unpacked')
    Write-Host "Build complete. Editor path: $(Join-Path $Output 'win-unpacked\EDGE.exe')"
    $answer = Read-Host 'Remove local build dependencies and caches? [y/N]'
    if ($answer -match '^\s*(y|yes)\s*$') {
        Remove-LocalDirectory $Tools
        Write-Host 'Local build dependencies and caches removed.'
    }
} catch {
    [Console]::Error.WriteLine("EDGE build failed: $($_.Exception.Message)")
    exit 1
} finally {
    if ($buildLock) { $buildLock.Dispose() }
}
