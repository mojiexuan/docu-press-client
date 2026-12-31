using System;
using System.IO;
using System.Runtime.InteropServices;

namespace DocuPress.Setup
{
    // Windows Shell 原生文件夹选择器。只声明所需的 COM 接口前缀，保留其余方法的槽位。
    internal static class FolderPicker
    {
        [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
        private class FileOpenDialog { }

        [ComImport, Guid("D57C7288-D4AD-4768-BE02-9D969532D960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileOpenDialog
        {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes();
            void SetFileTypeIndex();
            void GetFileTypeIndex();
            void Advise();
            void Unadvise();
            void SetOptions(uint options);
            void GetOptions(out uint options);
            void SetDefaultFolder();
            void SetFolder(IShellItem item);
            void GetFolder();
            void GetCurrentSelection();
            void SetFileName();
            void GetFileName();
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
            void SetFileNameLabel();
            void GetResult(out IShellItem item);
        }

        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem
        {
            void BindToHandler();
            void GetParent();
            void GetDisplayName(uint type, [MarshalAs(UnmanagedType.LPWStr)] out string path);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, PreserveSig = false)]
        static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out IShellItem item);

        internal static string Select(IntPtr owner, string folder)
        {
            var dialog = (IFileOpenDialog)new FileOpenDialog();
            IShellItem start = null, selected = null;
            try
            {
                uint options;
                dialog.GetOptions(out options);
                dialog.SetOptions(options | 0x20 | 0x40 | 0x02000000); // 目录、本地文件系统、不写入最近访问
                dialog.SetTitle("选择 DocuPress 安装位置");
                dialog.SetOkButtonLabel("选择文件夹");
                if (Directory.Exists(folder))
                {
                    Guid iid = typeof(IShellItem).GUID;
                    SHCreateItemFromParsingName(folder, IntPtr.Zero, ref iid, out start);
                    dialog.SetFolder(start);
                }
                int hr = dialog.Show(owner);
                if (hr == unchecked((int)0x800704C7)) return null;
                Marshal.ThrowExceptionForHR(hr);
                dialog.GetResult(out selected);
                string path;
                selected.GetDisplayName(0x80058000, out path);
                return path;
            }
            finally
            {
                if (selected != null) Marshal.ReleaseComObject(selected);
                if (start != null) Marshal.ReleaseComObject(start);
                Marshal.ReleaseComObject(dialog);
            }
        }
    }
}
