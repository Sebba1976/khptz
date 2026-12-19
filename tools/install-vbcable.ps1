param([Parameter(Mandatory=$true)][string]$Package,[switch]$VerifyOnly)
$ErrorActionPreference='Stop'
if((Get-FileHash -LiteralPath $Package -Algorithm SHA256).Hash -ne 'BC44E8974191A5A2427D6C979E2DAB08DBB09925F3F435DFA2F0BA3E45B6EB90'){throw 'VB-CABLE package verification failed.'}
$driverDirectory=Join-Path ([IO.Path]::GetTempPath()) ('KH-VBCABLE-'+[guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $driverDirectory | Out-Null
try{
    Expand-Archive -LiteralPath $Package -DestinationPath $driverDirectory
    $driverSetup=Join-Path $driverDirectory 'VBCABLE_Setup_x64.exe'
    $signature=Get-AuthenticodeSignature -LiteralPath $driverSetup
    if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'BUREL VINCENT|Vincent Burel'){throw 'The VB-CABLE installer signature is not valid.'}
    if($VerifyOnly){Write-Output 'PASS original VB-CABLE package hash and installer Authenticode signature (driver not installed)';return}
    # The original visible vendor installer asks for installation consent. UAC
    # installs the signed machine-wide driver; this never changes default devices.
    $installer=Start-Process -FilePath $driverSetup -Verb RunAs -WorkingDirectory $driverDirectory -WindowStyle Normal -PassThru -Wait
    if($installer.ExitCode -notin @(0,1,3010)){throw ('VB-CABLE installer exit code '+$installer.ExitCode)}
    Write-Output 'VB-CABLE installer closed. Restart Windows if requested, then scan audio devices in KH Studio.'
}finally{
    $resolvedDriver=[IO.Path]::GetFullPath($driverDirectory)
    $resolvedTemp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
    if($resolvedDriver.StartsWith($resolvedTemp) -and (Split-Path -Leaf $resolvedDriver).StartsWith('KH-VBCABLE-')){Remove-Item -LiteralPath $resolvedDriver -Recurse -Force -ErrorAction SilentlyContinue}
}
