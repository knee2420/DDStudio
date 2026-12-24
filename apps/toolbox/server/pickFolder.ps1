# 탐색기와 같은 폴더 고르기 창을 띄우고, 고른 경로를 적는다. 그만두면 아무것도 적지 않는다.
# .NET이 바로 주는 창은 옛날 모양이라 윈도우의 창을 직접 부른다. 한글이 깨지지 않게 BOM이 있는 UTF-8로 저장한다
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem {
  void BindToHandler(IntPtr a, ref Guid b, ref Guid c, out IntPtr d);
  void GetParent(out IShellItem a);
  void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name);
}

[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(uint a, IntPtr b);
  void SetFileTypeIndex(uint a);
  void GetFileTypeIndex(out uint a);
  void Advise(IntPtr a, out uint b);
  void Unadvise(uint a);
  void SetOptions(uint a);
  void GetOptions(out uint a);
  void SetDefaultFolder(IShellItem a);
  void SetFolder(IShellItem a);
  void GetFolder(out IShellItem a);
  void GetCurrentSelection(out IShellItem a);
  void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string a);
  void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string a);
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string a);
  void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string a);
  void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string a);
  void GetResult(out IShellItem a);
}

public static class FolderPicker {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid id, out IShellItem item);

  public static string Pick(IntPtr owner, string start) {
    var dialog = (IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")));
    uint options;
    dialog.GetOptions(out options);
    dialog.SetOptions(options | 0x20 | 0x40);
    dialog.SetTitle("저장할 폴더 고르기");
    dialog.SetOkButtonLabel("이 폴더 쓰기");
    try {
      var id = typeof(IShellItem).GUID;
      IShellItem folder;
      SHCreateItemFromParsingName(start, IntPtr.Zero, ref id, out folder);
      dialog.SetFolder(folder);
    } catch (Exception) { }
    int result = dialog.Show(owner);
    if (result == unchecked((int)0x800704C7)) return "";
    Marshal.ThrowExceptionForHR(result);
    IShellItem picked;
    dialog.GetResult(out picked);
    string path;
    picked.GetDisplayName(0x80058000, out path);
    return path;
  }
}
'@
# 브라우저 뒤에 숨지 않게, 늘 위에 있는 보이지 않는 창에 붙인다
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; FormBorderStyle = 'None'; Width = 1; Height = 1; StartPosition = 'CenterScreen' }
$owner.Show()
$owner.Activate()
[Console]::Out.Write([FolderPicker]::Pick($owner.Handle, $env:TOOLBOX_START))
$owner.Dispose()
