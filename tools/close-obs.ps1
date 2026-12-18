param([ValidateSet('List','Close')][string]$Mode='List',[string]$Targets='[]')
$ErrorActionPreference='Stop'
$studioSession=(Get-Process -Id $PID).SessionId
function Find-Obs {
    @(Get-Process -Name obs64,obs32 -ErrorAction SilentlyContinue | Where-Object SessionId -eq $studioSession | ForEach-Object {
        @{pid=$_.Id;started=$_.StartTime.ToUniversalTime().Ticks.ToString()}
    })
}
if($Mode -eq 'List'){ConvertTo-Json -InputObject @(Find-Obs) -Compress;exit 0}
$studioTargets=@($Targets | ConvertFrom-Json)
if($studioTargets.Count -gt 10){throw 'Too many OBS processes for a shutdown request'}
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class KhObsClose {
    private delegate bool EnumProc(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr data);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, IntPtr wparam, IntPtr lparam);
    public static bool Close(uint process) {
        var windows=new List<IntPtr>();
        EnumWindows((window,data)=>{
            uint owner;GetWindowThreadProcessId(window,out owner);
            if(owner!=process)return true;
            var title=new StringBuilder(1024);var kind=new StringBuilder(256);
            GetWindowText(window,title,title.Capacity);GetClassName(window,kind,kind.Capacity);
            if(title.ToString().StartsWith("OBS",StringComparison.OrdinalIgnoreCase)&&kind.ToString().StartsWith("Qt",StringComparison.Ordinal))windows.Add(window);
            return true;
        },IntPtr.Zero);
        foreach(var window in windows){ShowWindowAsync(window,4);PostMessage(window,0x0010,IntPtr.Zero,IntPtr.Zero);}
        return windows.Count>0;
    }
}
'@
function Matching-Obs($target) {
    $found=Get-Process -Id ([int]$target.pid) -ErrorAction SilentlyContinue
    if($found -and $found.SessionId -eq $studioSession -and $found.ProcessName -in @('obs64','obs32') -and $found.StartTime.ToUniversalTime().Ticks.ToString() -eq [string]$target.started){return $found}
}
foreach($target in $studioTargets){if(Matching-Obs $target){[void][KhObsClose]::Close([uint32]$target.pid)}}
$studioDeadline=[DateTime]::UtcNow.AddSeconds(60)
do {
    $studioRemaining=@($studioTargets | Where-Object {Matching-Obs $_})
    if(-not $studioRemaining.Count){break}
    Start-Sleep -Milliseconds 200
} while([DateTime]::UtcNow -lt $studioDeadline)
ConvertTo-Json -InputObject @($studioRemaining | ForEach-Object {@{pid=[int]$_.pid;started=[string]$_.started}}) -Compress
