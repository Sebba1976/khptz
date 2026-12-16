# Read Windows display numbers and device-interface IDs, matching OBS monitor_id.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class KHDisplay {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct DEVICE {
    public int cb;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string DeviceName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceString;
    public uint StateFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceID;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string DeviceKey;
  }
  public class Display { public string deviceId; public string windowsName; public string name; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  static extern bool EnumDisplayDevices(string name, uint index, ref DEVICE value, uint flags);
  public static List<Display> Read() {
    var result = new List<Display>();
    for (uint i=0; i<64; i++) {
      var adapter = new DEVICE(); adapter.cb = Marshal.SizeOf(adapter);
      if (!EnumDisplayDevices(null, i, ref adapter, 0)) break;
      if ((adapter.StateFlags & 1) == 0) continue;
      for (uint j=0; j<64; j++) {
        var monitor = new DEVICE(); monitor.cb = Marshal.SizeOf(monitor);
        if (!EnumDisplayDevices(adapter.DeviceName, j, ref monitor, 1)) break;
        if ((monitor.StateFlags & 1) != 0) result.Add(new Display {deviceId=monitor.DeviceID, windowsName=adapter.DeviceName, name=monitor.DeviceString});
      }
    }
    return result;
  }
}
'@
ConvertTo-Json -InputObject @([KHDisplay]::Read()) -Compress
