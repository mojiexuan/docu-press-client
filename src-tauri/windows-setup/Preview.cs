using System;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace DocuPress.Setup
{
    // Local visual tests only. Never included in a release, and never invoke NSIS.
    internal sealed partial class Wizard
    {
        [STAThread]
        static int Main(string[] args)
        {
            try
            {
                string sample = @"D:\我的应用\Writing Tools\DocuPress";
                if (InstallArgs(Normalize(sample), false) != "/S /NS /D=" + sample ||
                    InstallArgs(Normalize(sample), true) != "/S /D=" + sample)
                    throw new Exception("Invalid NSIS arguments");
                foreach (string bad in new [] { @"C:\", "relative", @"C:\..\Other", @"D:\folder|a", @"\\host\share" })
                {
                    try { Normalize(bad); }
                    catch (ArgumentException) { continue; }
                    throw new Exception("Unsafe destination allowed: " + bad);
                }

                var app = new Application();
                var wizard = new Wizard();
                wizard.window.Measure(new Size(Double.PositiveInfinity, Double.PositiveInfinity));
                wizard.window.Arrange(new Rect(wizard.window.DesiredSize));
                wizard.Save(args[0], "setup");
                wizard.ApplySelectedFolder(@"D:\");
                if (wizard.directory.Text != @"D:\DocuPress") throw new Exception("Invalid drive selection");
                wizard.Save(args[0], "setup-drive");
                wizard.ApplySelectedFolder(@"D:\Tools\docupress\");
                wizard.ApplySelectedFolder(null);
                if (wizard.directory.Text != @"D:\Tools\docupress") throw new Exception("Duplicate folder or lost selection");
                wizard.ApplySelectedFolder(@"D:\我的应用\Writing Tools");
                wizard.ApplySelectedFolder(wizard.directory.Text);
                if (wizard.directory.Text != sample) throw new Exception("Invalid install folder");
                wizard.shortcuts.IsChecked = false;
                wizard.Save(args[0], "setup-custom");
                wizard.SetStage(false, true);
                wizard.Save(args[0], "setup-finished");
                Console.WriteLine("Verified Windows setup layout and install paths: " + args[0]);
                app.Shutdown();
                return 0;
            }
            catch (Exception e)
            {
                Console.Error.WriteLine(e);
                return 1;
            }
        }

        void Save(string output, string name)
        {
            var visual = (FrameworkElement)window.Content;
            visual.Measure(new Size(Double.PositiveInfinity, Double.PositiveInfinity));
            visual.Arrange(new Rect(visual.DesiredSize));
            visual.UpdateLayout();
            var image = new RenderTargetBitmap((int)(visual.DesiredSize.Width * 2),
                (int)(visual.DesiredSize.Height * 2), 192, 192, PixelFormats.Pbgra32);
            image.Render(visual);
            var file = new PngBitmapEncoder();
            file.Frames.Add(BitmapFrame.Create(image));
            using (var stream = File.Create(Path.Combine(output, name + ".png"))) file.Save(stream);
        }
    }
}
