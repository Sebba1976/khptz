$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class KhAudioDevices {
 [ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
 [ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum {
  [PreserveSig]int EnumAudioEndpoints(int flow,uint mask,out ICollection devices);
  [PreserveSig]int GetDefaultAudioEndpoint(int flow,int role,out IDevice device);
 }
 [ComImport,Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ICollection {
  [PreserveSig]int GetCount(out uint count); [PreserveSig]int Item(uint index,out IDevice device);
 }
 [ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevice {
  [PreserveSig]int Activate(ref Guid iid,uint context,IntPtr parameters,out IntPtr instance);
  [PreserveSig]int OpenPropertyStore(uint access,out IProperties properties);
  [PreserveSig]int GetId([MarshalAs(UnmanagedType.LPWStr)]out string id);
  [PreserveSig]int GetState(out uint state);
 }
 [StructLayout(LayoutKind.Sequential)] struct Key { public Guid format; public uint id; }
 [StructLayout(LayoutKind.Explicit,Size=24)] struct Value { [FieldOffset(0)]public ushort type; [FieldOffset(8)]public IntPtr pointer; }
 [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IProperties {
  [PreserveSig]int GetCount(out uint count); [PreserveSig]int GetAt(uint index,out Key key); [PreserveSig]int GetValue(ref Key key,out Value value);
 }
 [DllImport("ole32.dll")]static extern int PropVariantClear(ref Value value);
 public class Endpoint { public string id; public string name; public string flow; public bool defaultCommunications; public bool defaultRecording; }
 static string DefaultId(IEnum enumerator,int role){
  IDevice device;int status=enumerator.GetDefaultAudioEndpoint(1,role,out device);
  if(status<0||device==null)return null;
  try{string id;Marshal.ThrowExceptionForHR(device.GetId(out id));return id;}finally{Marshal.ReleaseComObject(device);}
 }
 public static Endpoint[] Read(){
  var result=new List<Endpoint>();var enumerator=(IEnum)new Enumerator();
  try{string communications=DefaultId(enumerator,2),recording=DefaultId(enumerator,0);for(int flow=0;flow<2;flow++){
   ICollection devices;Marshal.ThrowExceptionForHR(enumerator.EnumAudioEndpoints(flow,1,out devices));
   try{uint count;Marshal.ThrowExceptionForHR(devices.GetCount(out count));for(uint i=0;i<count;i++){
    IDevice device;Marshal.ThrowExceptionForHR(devices.Item(i,out device));
    try{string id;Marshal.ThrowExceptionForHR(device.GetId(out id));IProperties properties;Marshal.ThrowExceptionForHR(device.OpenPropertyStore(0,out properties));
     try{var key=new Key{format=new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),id=14};Value value;Marshal.ThrowExceptionForHR(properties.GetValue(ref key,out value));
      try{result.Add(new Endpoint{id=id,name=value.type==31?Marshal.PtrToStringUni(value.pointer):id,flow=flow==0?"render":"capture",defaultCommunications=flow==1&&String.Equals(id,communications,StringComparison.OrdinalIgnoreCase),defaultRecording=flow==1&&String.Equals(id,recording,StringComparison.OrdinalIgnoreCase)});}finally{PropVariantClear(ref value);}
     }finally{Marshal.ReleaseComObject(properties);}
    }finally{Marshal.ReleaseComObject(device);}
   }}finally{Marshal.ReleaseComObject(devices);}
  }}finally{Marshal.ReleaseComObject(enumerator);}return result.ToArray();
 }
}
'@
ConvertTo-Json -InputObject @([KhAudioDevices]::Read()) -Compress
