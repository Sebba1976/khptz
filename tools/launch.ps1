param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$studioRoot = Split-Path -Parent $PSScriptRoot
$studioUrl = 'http://127.0.0.1:19101'
$studioRunning = $false
try {
    $studioState = Invoke-RestMethod -Uri "$studioUrl/api/state" -TimeoutSec 2
    $studioRunning = $studioState.app -eq 'KH Studio' -and $studioState.serviceProtocol -eq 2 -and $studioState.capabilities.remotePin -eq 1 -and $studioState.capabilities.backgroundStartup -eq 1
} catch { }
if ($studioState.app -eq 'KH Studio' -and ($studioState.serviceProtocol -ne 2 -or $studioState.capabilities.remotePin -ne 1 -or $studioState.capabilities.backgroundStartup -ne 1)) { throw 'Quit the older KH Studio background controller, then open this updated version.' }
if (-not $studioRunning) {
    $studioNode = $null
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($nodeCommand) {
        $nodeVersion = & $nodeCommand.Source --version
        if ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -ge 24) { $studioNode = $nodeCommand.Source }
    }
    if (-not $studioNode) {
        $bundledNodes = Get-ChildItem -LiteralPath (Join-Path $env:APPDATA 'Elgato/StreamDeck/NodeJS') -Filter node.exe -Recurse -ErrorAction SilentlyContinue
        $studioNode = $bundledNodes | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
    if (-not $studioNode) { throw 'Install Node.js 24 or Stream Deck 7.1+, then open KH Studio again.' }
    $studioData = Join-Path $env:APPDATA 'KH Studio'
    New-Item -ItemType Directory -Path $studioData -Force | Out-Null
    $studioEntry = Join-Path $studioRoot 'src/main.mjs'
    Start-Process -FilePath $studioNode -ArgumentList @(('"' + $studioEntry + '"')) -WorkingDirectory $studioRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $studioData 'startup.log') -RedirectStandardError (Join-Path $studioData 'startup-error.log')
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 300
        try { $studioState = Invoke-RestMethod -Uri "$studioUrl/api/state" -TimeoutSec 1; if ($studioState.app -eq 'KH Studio' -and $studioState.serviceProtocol -eq 2 -and $studioState.capabilities.remotePin -eq 1 -and $studioState.capabilities.backgroundStartup -eq 1) { $studioRunning = $true; break } } catch { }
    }
}
if (-not $studioRunning) { throw 'KH Studio could not start. See %APPDATA%/KH Studio/startup-error.log' }
if (-not $NoBrowser) { Start-Process $studioUrl }
