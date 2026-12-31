using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

namespace DocuPress.Setup
{
    internal sealed partial class Wizard
    {
        const string Binary = "docu-press-client.exe";
        readonly Window window;
        readonly TextBox directory;
        readonly Button action;
        readonly CheckBox shortcuts;
        readonly TextBlock error;
        readonly string installed;
        bool busy;
        bool finished;

        T Find<T>(string id) where T : FrameworkElement { return (T)window.FindName(id); }

        static Stream Asset(string name)
        {
            return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        }

        static BitmapImage ImageFrom(string name)
        {
            var image = new BitmapImage();
            using (var input = Asset(name))
            {
                image.BeginInit();
                image.CacheOption = BitmapCacheOption.OnLoad;
                image.StreamSource = input;
                image.EndInit();
            }
            image.Freeze();
            return image;
        }

        static string ExistingDirectory()
        {
            using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
            using (var key = hive.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\DocuPress"))
            {
                if (key == null) return null;
                string path = (key.GetValue("InstallLocation") as string ?? "").Trim('"');
                return File.Exists(Path.Combine(path, Binary)) && File.Exists(Path.Combine(path, "uninstall.exe"))
                    ? path : null;
            }
        }

        Wizard()
        {
            using (var xaml = Asset("Setup.xaml")) window = (Window)XamlReader.Load(xaml);
            directory = Find<TextBox>("Directory");
            action = Find<Button>("Action");
            shortcuts = Find<CheckBox>("Shortcuts");
            error = Find<TextBlock>("Error");
            installed = ExistingDirectory();
            directory.Text = installed ?? Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DocuPress");
            if (installed != null) Find<TextBlock>("Label").Text = "更新安装";
            Find<TextBlock>("Build").Text = "版本 " + Build.Version + "    ·    Windows " + Build.Arch;
            Find<TextBlock>("Space").Text = "需要约 " + Build.Megabytes + " MB 空间";
            var banner = Find<Border>("Banner");
            banner.Background = new ImageBrush(ImageFrom("Lake")) { Stretch = Stretch.UniformToFill };
            RenderOptions.SetBitmapScalingMode(banner, BitmapScalingMode.HighQuality);
            window.Icon = Find<Image>("Logo").Source = ImageFrom("Logo");
            banner.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e) {
                if (e.LeftButton == MouseButtonState.Pressed) window.DragMove();
            };
            Find<Button>("Minimize").Click += delegate { window.WindowState = WindowState.Minimized; };
            Find<Button>("Close").Click += delegate { window.Close(); };
            window.Closing += delegate(object sender, System.ComponentModel.CancelEventArgs e) { e.Cancel = busy; };
            window.PreviewKeyDown += delegate(object sender, KeyEventArgs e) {
                if (e.Key == Key.Escape && !busy) window.Close();
            };
            Find<Button>("Browse").Click += delegate {
                try
                {
                    ApplySelectedFolder(FolderPicker.Select(new WindowInteropHelper(window).Handle, directory.Text));
                }
                catch { error.Text = "无法打开文件夹选择器，请直接输入安装目录。"; }
            };
            directory.TextChanged += delegate { error.Text = ""; };
            action.Click += Install;
        }

        void ApplySelectedFolder(string path)
        {
            if (String.IsNullOrEmpty(path)) return;
            string folder = path.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            directory.Text = String.Equals(Path.GetFileName(folder), "DocuPress", StringComparison.OrdinalIgnoreCase)
                || String.Equals(folder, installed, StringComparison.OrdinalIgnoreCase)
                ? folder : Path.Combine(path, "DocuPress");
        }

        internal static string Normalize(string input)
        {
            string path = input.Trim().Replace('/', '\\').TrimEnd('\\');
            if (path.Length < 4 || path[1] != ':' || path[2] != '\\' ||
                !((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z')))
                throw new ArgumentException("请输入完整的本地安装目录，例如 D:\\应用\\DocuPress。");
            foreach (var segment in path.Substring(3).Split('\\'))
            {
                if (segment.Length == 0 || segment.EndsWith(".") || segment.EndsWith(" ") ||
                    segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    throw new ArgumentException("目录名称无效，请检查路径中的特殊字符。");
            }
            return Path.GetFullPath(path);
        }

        string CheckDestination()
        {
            string path = Normalize(directory.Text);
            if (installed != null && !String.Equals(path, installed, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("已安装 DocuPress。请选择原安装位置，或先卸载旧版再更换目录。");
            if (File.Exists(path)) throw new ArgumentException("该位置已有同名文件，请更换目录。");
            if (installed == null && Directory.Exists(path) && Directory.GetFileSystemEntries(path).Length > 0)
                throw new ArgumentException("该目录已有其他文件，请更换安装位置或输入新的目录名。");
            if (new DriveInfo(Path.GetPathRoot(path)).AvailableFreeSpace < Build.Megabytes * 1048576L)
                throw new ArgumentException("磁盘可用空间不足，请更换安装位置。");
            Directory.CreateDirectory(path);
            string probe = Path.Combine(path, Path.GetRandomFileName());
            using (new FileStream(probe, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose)) { }
            return path;
        }

        static bool Running()
        {
            var processes = Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Binary));
            foreach (var p in processes) p.Dispose();
            return processes.Length > 0;
        }

        internal static string InstallArgs(string path, bool links)
        {
            // NSIS /D= 必须置于最后，即使路径包含空格也不能加引号。
            return (links ? "/S /D=" : "/S /NS /D=") + path;
        }

        static int RunPayload(string arguments)
        {
            string temp = Path.Combine(Path.GetTempPath(), "DocuPress-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            string target = Path.Combine(temp, "DocuPress-Setup.exe");
            try
            {
                using (var payload = Asset("DocuPress.Setup.NSIS"))
                using (var file = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    payload.CopyTo(file);
                using (var setup = Process.Start(new ProcessStartInfo(target, arguments) {
                    UseShellExecute = false, WorkingDirectory = temp
                }))
                {
                    setup.WaitForExit();
                    return setup.ExitCode;
                }
            }
            finally
            {
                try { File.Delete(target); Directory.Delete(temp); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        void SetStage(bool installing, bool done)
        {
            finished = done;
            busy = installing;
            action.Visibility = busy ? Visibility.Collapsed : Visibility.Visible;
            Find<Button>("Close").IsEnabled = !busy;
            Find<ProgressBar>("Progress").Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
            var form = busy || done ? Visibility.Collapsed : Visibility.Visible;
            shortcuts.Visibility = Find<Grid>("Location").Visibility = Find<TextBlock>("Space").Visibility = form;
            var status = Find<TextBlock>("Status");
            status.Visibility = form == Visibility.Visible ? Visibility.Collapsed : Visibility.Visible;
            status.Text = directory.Text;
            Find<TextBlock>("Heading").Text = busy ? "正在安装 DocuPress…" : done ? "安装完成" : "安装位置";
            Find<TextBlock>("Label").Text = done ? "启动 DocuPress" : installed != null ? "更新安装" : "立即安装";
        }

        async void Install(object sender, RoutedEventArgs args)
        {
            if (busy) return;
            if (finished)
            {
                try
                {
                    Process.Start(new ProcessStartInfo(Path.Combine(directory.Text, Binary)) {
                        WorkingDirectory = directory.Text, UseShellExecute = false
                    });
                    window.Close();
                }
                catch { error.Text = "暂时无法启动，请从安装目录打开 DocuPress。"; }
                return;
            }
            error.Text = "";
            try
            {
                if (Running()) { error.Text = "请先保存笔记并退出 DocuPress，再继续安装。"; return; }
                string path = CheckDestination();
                string command = InstallArgs(path, shortcuts.IsChecked == true);
                directory.Text = path;
                SetStage(true, false);
                int code = await Task.Run(() => RunPayload(command));
                if (code != 0 || !File.Exists(Path.Combine(path, Binary)) ||
                    !File.Exists(Path.Combine(path, "uninstall.exe")))
                    error.Text = "安装未完成，请检查目录权限和 WebView2 运行环境后重试。";
                else finished = true;
            }
            catch (ArgumentException ex) { error.Text = ex.Message; }
            catch (UnauthorizedAccessException) { error.Text = "没有该目录的写入权限，请更换安装位置。"; }
            catch (IOException) { error.Text = "无法写入该位置，请检查磁盘和目录是否可用。"; }
            catch { error.Text = "无法启动安装程序，请重新下载安装包。"; }
            finally { SetStage(false, finished); }
        }

#if !PREVIEW
        [STAThread]
        static int Main(string[] args)
        {
            bool created;
            using (var mutex = new Mutex(true, @"Local\DocuPress.Setup", out created))
            {
                if (!created) return 1618;
                try
                {
                    // 为命令行部署保留 NSIS 原参数及引号，桌面双击始终打开自定义向导。
                    if (Array.Exists(args, a => a == "/S" || a == "/P" || a == "/UPDATE"))
                    {
                        if (Running()) return 1618;
                        string raw = Environment.CommandLine;
                        int end = raw[0] == '"' ? raw.IndexOf('"', 1) + 1 : raw.IndexOf(' ');
                        return RunPayload(raw.Substring(end).TrimStart());
                    }
                    var app = new Application();
                    var wizard = new Wizard();
                    return app.Run(wizard.window);
                }
                catch (Exception ex)
                {
                    Trace.TraceError(ex.ToString());
                    if (args.Length == 0)
                        MessageBox.Show("无法打开安装向导，请检查安装包是否完整。", "DocuPress", MessageBoxButton.OK, MessageBoxImage.Error);
                    return 1;
                }
            }
        }
#endif
    }
}
