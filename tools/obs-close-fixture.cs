// Native hidden-window fixture; no OBS installation, cameras or real output.
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class ObsCloseFixture {
    delegate IntPtr WindowProc(IntPtr h,uint m,IntPtr w,IntPtr l);
    static WindowProc procedure=Handle;
    static string proof;
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct WindowClass {
        public uint style;public WindowProc procedure;public int clsExtra,wndExtra;public IntPtr instance,icon,cursor,background;
        public string menu,name;
    }
    [StructLayout(LayoutKind.Sequential)] struct Message {public IntPtr hwnd;public uint message;public IntPtr w,l;public uint time;public int x,y;public uint extra;}
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern ushort RegisterClass(ref WindowClass value);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint ex,string cls,string title,uint style,int x,int y,int w,int h,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr data);
    [DllImport("user32.dll")] static extern int GetMessage(out Message value,IntPtr window,uint first,uint last);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref Message value);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Message value);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr h,uint m,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32.dll")] static extern void PostQuitMessage(int code);
    static IntPtr Handle(IntPtr h,uint m,IntPtr w,IntPtr l){
        if(m==0x0010){File.WriteAllText(proof+".closed","normal WM_CLOSE");DestroyWindow(h);return IntPtr.Zero;}
        if(m==0x0002){PostQuitMessage(0);return IntPtr.Zero;}return DefWindowProc(h,m,w,l);
    }
    [STAThread] public static void Main(string[] args){
        proof=args[0];var cls=new WindowClass();cls.name="QtKHShutdownFixture";cls.procedure=procedure;
        if(RegisterClass(ref cls)==0)throw new Exception("Cannot register fixture window");
        if(CreateWindowEx(0,cls.name,"OBS Shutdown Fixture",0x00CF0000,0,0,300,200,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero)==IntPtr.Zero)throw new Exception("Cannot create fixture window");
        File.WriteAllText(proof+".ready","hidden");Message msg;while(GetMessage(out msg,IntPtr.Zero,0,0)>0){TranslateMessage(ref msg);DispatchMessage(ref msg);}
    }
}
