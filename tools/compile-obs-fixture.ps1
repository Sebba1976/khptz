param([Parameter(Mandatory=$true)][string]$Output)
$ErrorActionPreference='Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'obs-close-fixture.cs') -OutputAssembly $Output -OutputType WindowsApplication
