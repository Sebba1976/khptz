# Destructive installation checks run only on a disposable GitHub runner.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This install/uninstall test is restricted to disposable GitHub Actions runners.' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'The all-users installer test requires an elevated runner.' }
$studioRoot = Split-Path -Parent $PSScriptRoot
$studioPackage = Get-Content -LiteralPath (Join-Path $studioRoot 'package.json') -Raw | ConvertFrom-Json
$studioInstaller = Join-Path $studioRoot "dist\KH-Studio-$($studioPackage.version)-Setup.exe"
$studioInstallDirectory = Join-Path $env:ProgramFiles 'KH Studio'
$studioExecutable = Join-Path $studioInstallDirectory 'KH Studio.exe'
$studioUninstaller = Join-Path $studioInstallDirectory 'Uninstall KH Studio.exe'
$studioRunKey = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'
$studioShortcut = Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'KH Studio.lnk'
$studioCloseShortcut = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Close KH Studio and OBS.lnk'
$studioSentinelDirectory = Join-Path $env:APPDATA 'KH Studio'
$studioSentinel = Join-Path $studioSentinelDirectory 'install-test-preserve.txt'
if (Test-Path -LiteralPath $studioInstallDirectory) { throw 'Refusing to replace a pre-existing installation in this test.' }
New-Item -ItemType Directory -Path $studioSentinelDirectory -Force | Out-Null
Set-Content -LiteralPath $studioSentinel -Value 'Keep per-user settings across uninstall.'
& node (Join-Path $PSScriptRoot 'seed-upgrade-fixture.mjs')
if($LASTEXITCODE -ne 0){throw 'Could not seed the legacy admin setup'}
try {
    $studioSetup = Start-Process -FilePath $studioInstaller -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($studioSetup.ExitCode -notin @(0,3010)) { throw "Installer exit code $($studioSetup.ExitCode)" }
    if (-not (Test-Path -LiteralPath $studioExecutable)) { throw 'The all-users executable was not installed in Program Files.' }
    if (-not (Test-Path -LiteralPath $studioShortcut)) { throw 'The all-users Start menu shortcut is missing.' }
    if (-not (Test-Path -LiteralPath $studioCloseShortcut)) { throw 'The all-users desktop shutdown shortcut is missing.' }
    $studioShell=New-Object -ComObject WScript.Shell
    $studioCloseLink=$studioShell.CreateShortcut($studioCloseShortcut)
    if($studioCloseLink.TargetPath -ne $studioExecutable -or $studioCloseLink.Arguments -ne '--shutdown'){throw 'Shutdown shortcut does not target the installed clean-shutdown command.'}
    if($studioCloseLink.IconLocation -notlike '*\icons\shutdown.ico*' -or -not (Test-Path -LiteralPath (Join-Path $studioInstallDirectory 'resources\app\icons\shutdown.ico'))){throw 'The shutdown shortcut is not using its separate red icon.'}
    $studioStartup = (Get-ItemProperty -LiteralPath $studioRunKey -Name 'KH Studio').'KH Studio'
    if ($studioStartup -ne ('"' + $studioExecutable + '" --background')) { throw "Incorrect all-users startup command: $studioStartup" }
    $studioSharedData=Join-Path $env:ProgramData 'KH Studio\data'
    $studioBackupMarker=Get-Content -LiteralPath (Join-Path $studioSharedData 'update-version.json') -Raw | ConvertFrom-Json
    if($studioBackupMarker.version -ne $studioPackage.version){throw 'Installation did not record the version backup.'}
    $studioUpdateBackups=@(Get-ChildItem -LiteralPath (Join-Path $studioSharedData 'backups\updates') -Filter '*.zip')
    if($studioUpdateBackups.Count -ne 1 -or $studioUpdateBackups[0].Name -notmatch '\d{4}-\d{2}-\d{2}T'){throw 'Expected one dated pre-update settings archive.'}
    $env:KH_INSTALLED_EXE = $studioExecutable
    & node (Join-Path $PSScriptRoot 'smoke-desktop.mjs') --installed --background
    if ($LASTEXITCODE -ne 0) { throw 'Installed background/tray smoke test failed.' }
    & node (Join-Path $PSScriptRoot 'verify-upgrade.mjs')
    if($LASTEXITCODE -ne 0){throw 'Running legacy-helper upgrade test failed'}
    & (Join-Path $PSScriptRoot 'verify-shared-user.ps1') -InstalledExe $studioExecutable
    Write-Host 'PASS elevated all-users installation, machine startup registration and installed background/tray launch'
} finally {
    # Verify the resolved uninstaller target is exactly the expected Program Files app.
    if ($studioUninstaller -eq (Join-Path $env:ProgramFiles 'KH Studio\Uninstall KH Studio.exe') -and (Test-Path -LiteralPath $studioUninstaller)) {
        $studioRemoval = Start-Process -FilePath $studioUninstaller -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
        if ($studioRemoval.ExitCode -notin @(0,3010)) { throw "Uninstaller exit code $($studioRemoval.ExitCode)" }
        for ($attempt=0; $attempt -lt 50 -and (Test-Path -LiteralPath $studioExecutable); $attempt++) { Start-Sleep -Milliseconds 200 }
        if (Test-Path -LiteralPath $studioExecutable) { throw 'Uninstaller left the executable installed.' }
        if (Test-Path -LiteralPath $studioCloseShortcut) { throw 'Uninstaller left the desktop shutdown shortcut behind.' }
        $studioRemaining = (Get-ItemProperty -LiteralPath $studioRunKey -Name 'KH Studio' -ErrorAction SilentlyContinue).'KH Studio'
        if ($studioRemaining) { throw 'Uninstall left the all-users startup registration behind.' }
        if (-not (Test-Path -LiteralPath $studioSentinel)) { throw 'Uninstall removed per-user settings.' }
        if(-not (Test-Path -LiteralPath $studioUpdateBackups[0].FullName)){throw 'Uninstall removed the dated update backup.'}
        Write-Host 'PASS uninstall removes machine startup and preserves per-user settings'
    }
}
