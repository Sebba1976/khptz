param([ValidateSet('Bootstrap','StopController')]$Mode='Bootstrap',[string]$InstallDirectory,[int]$Port=19101,[string]$ApprovedProfile)
$ErrorActionPreference='Stop'
$sessionId=(Get-Process -Id $PID).SessionId
function Get-KhNode($process) {
    if ($process.Name -ne 'node.exe' -or $process.SessionId -ne $sessionId) { return $false }
    $match=[regex]::Match($process.CommandLine,'"([^"]+\.mjs)"|(\S+\.mjs)')
    if (-not $match.Success) { return $false }
    $entry=if($match.Groups[1].Success){$match.Groups[1].Value}else{$match.Groups[2].Value}
    $folder=Split-Path -Parent (Split-Path -Parent $entry)
    try { $package=Get-Content -LiteralPath (Join-Path $folder 'package.json') -Raw | ConvertFrom-Json; if($package.name -eq 'kh-studio-integration'){return $true} } catch {}
    return $entry -match '[\\/]org\.thirlmere\.kh(ptz|studio)\.sdPlugin[\\/]'
}
if($Mode -eq 'StopController') {
    $listener=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if(-not $listener){exit 0}
    $process=Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if(-not (Get-KhNode $process)){throw 'The old listener is not a verified KH Studio helper. It was left running.'}
    $state=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/state" -TimeoutSec 3
    if($state.app -ne 'KH Studio'){throw 'The listener is not KH Studio.'}
    try { Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/stop" -Method Post -ContentType 'application/json' -Headers @{'X-KH-Token'=$state.token} -Body '{}' -TimeoutSec 5 | Out-Null } catch { if($state.busy){throw 'Wait for the camera operation to finish before updating.'} }
    Stop-Process -Id $process.ProcessId
    exit 0
}
$source=Join-Path $InstallDirectory 'release\org.thirlmere.khstudio.sdPlugin'
$sourceManifest=Join-Path $source 'manifest.json'
if(-not (Test-Path -LiteralPath $sourceManifest)){throw 'The bundled KH Stream Deck plugin is missing.'}
$version=(Get-Content -LiteralPath $sourceManifest -Raw | ConvertFrom-Json).Version
$pluginRoot=Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins'
$target=Join-Path $pluginRoot 'org.thirlmere.khstudio.sdPlugin'
$legacy=Join-Path $pluginRoot 'org.thirlmere.khptz.sdPlugin'
$installedVersion='';try{$installedVersion=(Get-Content -LiteralPath (Join-Path $target 'manifest.json') -Raw | ConvertFrom-Json).Version}catch{}
$needsUpdate=$ApprovedProfile -or $installedVersion -ne $version -or -not (Test-Path -LiteralPath (Join-Path $target 'KH Studio.streamDeckProfile')) -or (Test-Path -LiteralPath $legacy)
if(-not $needsUpdate){exit 0}
if($ApprovedProfile -and -not (Test-Path -LiteralPath $ApprovedProfile -PathType Leaf)){throw 'The approved profile is missing. Preview it again.'}
$deck=Get-CimInstance Win32_Process -Filter "Name='StreamDeck.exe'" | Where-Object SessionId -eq $sessionId | Select-Object -First 1
$deckExe=if($deck){$deck.ExecutablePath}else{Join-Path $env:ProgramFiles 'Elgato\StreamDeck\StreamDeck.exe'}
# Only the current session's Stream Deck and its KH plugins are restarted.
if($deck){Stop-Process -Id $deck.ProcessId;Start-Sleep -Milliseconds 500}
# Preserve existing KH profile directories before deploying an approved change.
foreach($format in @('ProfilesV2','ProfilesV3')){
    $profiles=Join-Path (Split-Path -Parent $pluginRoot) $format
    if(Test-Path -LiteralPath $profiles){foreach($folder in (Get-ChildItem -LiteralPath $profiles -Directory -Filter '*.sdProfile' -Recurse)){
        try{$profileName=(Get-Content -LiteralPath (Join-Path $folder.FullName 'manifest.json') -Raw | ConvertFrom-Json).Name}catch{continue}
        if($profileName -in @('KH Studio','KH Studio - Presets','KH Studio - PTZ','KH Studio - 15 Key')){
            $backup=Join-Path (Split-Path -Parent $pluginRoot) ('KH Studio Backups\'+[DateTime]::UtcNow.Ticks+'\'+$format)
            New-Item -ItemType Directory -Path $backup -Force | Out-Null
            Copy-Item -LiteralPath $folder.FullName -Destination $backup -Recurse
        }
    }}
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.SessionId -eq $sessionId -and $_.CommandLine -match '[\\/]org\.thirlmere\.kh(ptz|studio)\.sdPlugin[\\/]' } | ForEach-Object {Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue}
New-Item -ItemType Directory -Path $pluginRoot -Force | Out-Null
foreach($folder in @($target,$legacy)) {
    if((Test-Path -LiteralPath $folder) -and [IO.Path]::GetFullPath($folder).StartsWith([IO.Path]::GetFullPath($pluginRoot)+'\')) {
        Move-Item -LiteralPath $folder -Destination ($folder+'.kh-backup-'+[DateTime]::UtcNow.Ticks)
    }
}
Copy-Item -LiteralPath $source -Destination $target -Recurse
if($ApprovedProfile){
    Copy-Item -LiteralPath $ApprovedProfile -Destination (Join-Path $target 'KH Studio.streamDeckProfile') -Force
    $approvedManifest=Get-Content -LiteralPath (Join-Path $target 'manifest.json') -Raw | ConvertFrom-Json
    $approvedManifest.Profiles[0].AutoInstall=$true
    [IO.File]::WriteAllText((Join-Path $target 'manifest.json'),($approvedManifest | ConvertTo-Json -Depth 20),[Text.UTF8Encoding]::new($false))
}
if(Test-Path -LiteralPath $deckExe){Start-Process -FilePath $deckExe -ArgumentList '--runinbk' -WindowStyle Hidden}
