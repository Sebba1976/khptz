param([string]$InstalledExe)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'This account test is restricted to disposable CI runners.'}
$shared=Join-Path $env:ProgramData 'KH Studio\data'
$source=Split-Path -Parent $PSScriptRoot
$username='KHStudioTestOperator'
$password=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))+'aA1!'
$secure=ConvertTo-SecureString $password -AsPlainText -Force
$credential=[Management.Automation.PSCredential]::new('.\'+$username,$secure)
$wrapper=Join-Path $shared 'ci-operator.ps1'
$proof=Join-Path $shared 'ci-operator.mjs'
$appRoot=Join-Path (Split-Path -Parent $InstalledExe) 'resources\app'
$moduleRoot=([Uri]($appRoot+'\')).AbsoluteUri
$script=@'
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {pathToFileURL} from 'node:url';
import {ConfigStore} from '__MODULE__src/config.mjs';
import {AdminAuth} from '__MODULE__src/admin-auth.mjs';
import {installedMachine,provisionObs} from '__MODULE__src/machine-settings.mjs';
import {prepareUserIntegration} from '__MODULE__src/user-integration.mjs';
const store=new ConfigStore(),machine=installedMachine();
assert.equal(userInfo().username,'KHStudioTestOperator');assert.equal(store.directory,machine.data);
assert.equal(store.config.cameraUrl,'http://192.168.55.88');assert.equal(store.data.buttons['B:0,0'].title,'Admin platform');
assert.ok(existsSync(join(store.directory,'remote-pin.json')));
assert.ok(new AdminAuth(store.directory).checkPin('0123'),'Admin PIN was not shared with the standard user');
const obsRoot=join(process.env.APPDATA,'obs-studio');assert.equal(provisionObs(store.directory,obsRoot),true);
assert.ok(existsSync(join(obsRoot,'basic','scenes','KH_Studio_Shared.json')));
assert.ok(existsSync(join(obsRoot,'basic','profiles','KH_Studio_Shared','basic.ini')));
await prepareUserIntegration(machine.resourcesDirectory);
assert.ok(existsSync(join(process.env.APPDATA,'Elgato','StreamDeck','Plugins','org.thirlmere.khstudio.sdPlugin','manifest.json')));
await import(pathToFileURL(join(process.env.APPDATA,'Elgato','StreamDeck','Plugins','org.thirlmere.khstudio.sdPlugin','src','remote.mjs')));
store.button('B','0,0',{mode:'preset',preset:2,title:'Operator platform'});
writeFileSync(join(store.directory,'ci-operator-result.json'),JSON.stringify({user:userInfo().username,shared:true,obs:true,streamDeck:true}));
'@
Set-Content -LiteralPath $proof -Value $script.Replace('__MODULE__',$moduleRoot) -Encoding utf8
$wrapperBody=@'
$ErrorActionPreference='Stop'
# This new headless account has not run Explorer to create its shell folders.
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$profile=(Get-ItemProperty -LiteralPath ('HKLM:\Software\Microsoft\Windows NT\CurrentVersion\ProfileList\'+$sid)).ProfileImagePath
$env:USERPROFILE=[Environment]::ExpandEnvironmentVariables($profile)
$env:APPDATA=Join-Path $env:USERPROFILE 'AppData\Roaming'
$env:LOCALAPPDATA=Join-Path $env:USERPROFILE 'AppData\Local'
New-Item -ItemType Directory -Path $env:APPDATA,$env:LOCALAPPDATA -Force | Out-Null
$env:ProgramData=[Environment]::GetFolderPath('CommonApplicationData')
$env:ELECTRON_RUN_AS_NODE='1'
$child=Start-Process -FilePath '__EXE__' -ArgumentList '"__SCRIPT__"' -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput (Join-Path $env:ProgramData 'KH Studio\data\ci-operator.log') -RedirectStandardError (Join-Path $env:ProgramData 'KH Studio\data\ci-operator-error.log')
exit $child.ExitCode
'@
Set-Content -LiteralPath $wrapper -Value $wrapperBody.Replace('__EXE__',$InstalledExe).Replace('__SCRIPT__',$proof) -Encoding utf8
try{
  New-LocalUser -Name $username -Password $secure -AccountNeverExpires | Out-Null
  if(-not (Get-LocalGroupMember -SID 'S-1-5-32-545' | Where-Object Name -like "*\$username")){Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $username}
  Start-Service seclogon
  $process=Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"'+$wrapper+'"')) -Credential $credential -LoadUserProfile -WindowStyle Hidden -Wait -PassThru
  if($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $shared 'ci-operator-result.json'))){Get-Content -LiteralPath (Join-Path $shared 'ci-operator.log') -Tail 30 -ErrorAction SilentlyContinue;Get-Content -LiteralPath (Join-Path $shared 'ci-operator-error.log') -Tail 30 -ErrorAction SilentlyContinue;throw "Standard-user migration proof failed with exit code $($process.ExitCode)"}
  $result=Get-Content -LiteralPath (Join-Path $shared 'ci-operator-result.json') -Raw | ConvertFrom-Json
  if($result.user -ne $username -or -not $result.shared -or -not $result.obs -or -not $result.streamDeck){throw 'Missing standard-user migration proof'}
  $settings=Get-Content -LiteralPath (Join-Path $shared 'settings.json') -Raw | ConvertFrom-Json
  if($settings.buttons.'B:0,0'.title -ne 'Operator platform'){throw 'Standard-user edits were not visible to the administrator'}
  Write-Host 'PASS actual standard-user read/write of admin app settings, PIN, OBS profile and Stream Deck plugin'
}finally{Remove-LocalUser -Name $username -ErrorAction SilentlyContinue}
