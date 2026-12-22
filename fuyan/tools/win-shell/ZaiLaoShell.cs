using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ZaiLaoShell
{
    static class NativeMethods
    {
        [DllImport("shell32.dll", SetLastError = true)]
        public static extern void SetCurrentProcessExplicitAppUserModelID(
            [MarshalAs(UnmanagedType.LPWStr)] string AppID);

        [DllImport("dwmapi.dll", PreserveSig = true)]
        public static extern int DwmSetWindowAttribute(
            IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        public const int SW_RESTORE = 9;
        public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        public const int DWMWA_BORDER_COLOR = 34;
        public const int DWMWA_CAPTION_COLOR = 35;
        public const int DWMWA_TEXT_COLOR = 36;

        public static int ToColorRef(int r, int g, int b)
        {
            return (b << 16) | (g << 8) | r;
        }
    }

    public class MainForm : Form
    {
        private readonly string _appRoot;
        private readonly string _dataRoot;
        private readonly string _baseUrl;
        private readonly int _port;
        private Process _serverProc;
        private bool _ownsServer;
        private WebView2 _webView;
        private string _currentTheme = "light";

        public MainForm(string appRoot, string dataRoot, int port)
        {
            _appRoot = appRoot;
            _dataRoot = dataRoot;
            _port = port;
            _baseUrl = "http://127.0.0.1:" + port;

            Text = "\u518d\u635e\u6211\u4e00\u4e0b"; // 再捞我一下
            MinimumSize = new Size(920, 620);
            Size = new Size(1360, 860);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            _currentTheme = ReadInitialTheme();
            ApplySurfaceTheme(_currentTheme);

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = _currentTheme == "dark"
                    ? Color.FromArgb(13, 15, 20)
                    : Color.FromArgb(247, 248, 250)
            };
            Controls.Add(_webView);

            HandleCreated += (s, e) => ApplyDwmTheme(_currentTheme);
            Shown += async (s, e) => await InitializeAppAsync();
            FormClosing += (s, e) => ShutdownBackendIfOwned();
        }

        private string ReadInitialTheme()
        {
            try
            {
                string cfgPath = Path.Combine(_dataRoot, "config.json");
                if (File.Exists(cfgPath))
                {
                    string json = File.ReadAllText(cfgPath, Encoding.UTF8);
                    var m = Regex.Match(json, "\"theme\"\\s*:\\s*\"(dark|light)\"", RegexOptions.IgnoreCase);
                    if (m.Success) return m.Groups[1].Value.ToLowerInvariant();
                }
            }
            catch { }
            return "light";
        }

        private void ApplySurfaceTheme(string theme)
        {
            bool isDark = string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase);
            _currentTheme = isDark ? "dark" : "light";
            Color bg = isDark ? Color.FromArgb(13, 15, 20) : Color.FromArgb(247, 248, 250);
            BackColor = bg;
            if (_webView != null)
            {
                try { _webView.DefaultBackgroundColor = bg; } catch { }
            }
            if (IsHandleCreated) ApplyDwmTheme(_currentTheme);
        }

        private void ApplyDwmTheme(string theme)
        {
            if (!IsHandleCreated) return;
            bool isDark = string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase);
            try
            {
                int darkMode = isDark ? 1 : 0;
                NativeMethods.DwmSetWindowAttribute(
                    Handle, NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkMode, Marshal.SizeOf(typeof(int)));

                int caption = isDark
                    ? NativeMethods.ToColorRef(13, 15, 20)     // #0D0F14
                    : NativeMethods.ToColorRef(247, 248, 250); // #F7F8FA
                NativeMethods.DwmSetWindowAttribute(
                    Handle, NativeMethods.DWMWA_CAPTION_COLOR, ref caption, Marshal.SizeOf(typeof(int)));

                int text = isDark
                    ? NativeMethods.ToColorRef(241, 243, 247)  // #F1F3F7
                    : NativeMethods.ToColorRef(17, 19, 24);    // #111318
                NativeMethods.DwmSetWindowAttribute(
                    Handle, NativeMethods.DWMWA_TEXT_COLOR, ref text, Marshal.SizeOf(typeof(int)));

                int border = isDark
                    ? NativeMethods.ToColorRef(37, 42, 54)     // #252A36
                    : NativeMethods.ToColorRef(220, 225, 234); // #DCE1EA
                NativeMethods.DwmSetWindowAttribute(
                    Handle, NativeMethods.DWMWA_BORDER_COLOR, ref border, Marshal.SizeOf(typeof(int)));
            }
            catch { }
        }

        private async Task InitializeAppAsync()
        {
            try
            {
                bool ready = await EnsureBackendRunningAsync();
                if (!ready)
                {
                    MessageBox.Show(
                        "\u672c\u5730\u540e\u53f0\u670d\u52a1\u542f\u52a8\u8d85\u65f6\uff0c\u8bf7\u68c0\u67e5 server.js \u4e0e runtime\\node\\node.exe \u662f\u5426\u5b8c\u6574\u3002",
                        "\u518d\u635e\u6211\u4e00\u4e0b",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    Close();
                    return;
                }

                string userDataFolder = Path.Combine(_dataRoot, "webview2");
                Directory.CreateDirectory(userDataFolder);

                var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                await _webView.EnsureCoreWebView2Async(env);

                var core = _webView.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = true;
                core.Settings.AreDefaultContextMenusEnabled = true;
                core.Settings.IsZoomControlEnabled = true;
                core.Settings.IsPinchZoomEnabled = false;

                core.DocumentTitleChanged += (s, e) =>
                {
                    string t = core.DocumentTitle;
                    if (!string.IsNullOrWhiteSpace(t)) Text = t;
                };

                core.NewWindowRequested += (s, e) =>
                {
                    string uri = e.Uri ?? "";
                    if (uri.StartsWith(_baseUrl, StringComparison.OrdinalIgnoreCase))
                    {
                        e.Handled = true;
                        core.Navigate(uri);
                    }
                    else if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                             uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        e.Handled = true;
                        try
                        {
                            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                        }
                        catch { }
                    }
                };

                core.WebMessageReceived += (s, e) =>
                {
                    try
                    {
                        string raw = e.WebMessageAsJson ?? "";
                        var m = Regex.Match(raw, "\"theme\"\\s*:\\s*\"(dark|light)\"", RegexOptions.IgnoreCase);
                        if (m.Success)
                        {
                            string next = m.Groups[1].Value.ToLowerInvariant();
                            if (InvokeRequired) BeginInvoke(new Action(() => ApplySurfaceTheme(next)));
                            else ApplySurfaceTheme(next);
                        }
                    }
                    catch { }
                };

                core.NavigationCompleted += async (s, e) =>
                {
                    try
                    {
                        string res = await core.ExecuteScriptAsync("document.documentElement.dataset.theme || ''");
                        if (res != null)
                        {
                            string clean = res.Trim('"', ' ');
                            if (clean == "dark" || clean == "light")
                            {
                                ApplySurfaceTheme(clean);
                            }
                        }
                    }
                    catch { }
                };

                core.Navigate(_baseUrl + "/");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "\u539f\u751f\u7a97\u53e3\u521d\u59cb\u5316\u5931\u8d25\uff1a\n" + ex.Message,
                    "\u518d\u635e\u6211\u4e00\u4e0b",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Close();
            }
        }

        private bool IsBackendAlive()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(_baseUrl + "/api/health");
                req.Method = "GET";
                req.Timeout = 450;
                req.ReadWriteTimeout = 450;
                req.Proxy = null;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    var health = new JavaScriptSerializer().Deserialize<BackendHealth>(reader.ReadToEnd());
                    return health != null && health.app == "fuyan"
                        && string.Equals(health.root, _appRoot, StringComparison.OrdinalIgnoreCase)
                        && string.Equals(health.dataDir, _dataRoot, StringComparison.OrdinalIgnoreCase);
                }
            }
            catch
            {
                return false;
            }
        }

        private class BackendHealth
        {
            public string app { get; set; }
            public string root { get; set; }
            public string dataDir { get; set; }
        }

        private async Task<bool> EnsureBackendRunningAsync()
        {
            if (await Task.Run(() => IsBackendAlive())) return true;

            string serverJs = Path.Combine(_appRoot, "server.js");
            if (!File.Exists(serverJs)) return false;

            string bundledNode = Path.Combine(_appRoot, "runtime", "node", "node.exe");
            string nodeExe = File.Exists(bundledNode) ? bundledNode : "node";

            var psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = "\"" + serverJs + "\" --port " + _port + " --no-open",
                WorkingDirectory = _appRoot,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };

            psi.EnvironmentVariables["FUYAN_DATA"] = _dataRoot;
            _serverProc = Process.Start(psi);
            _ownsServer = _serverProc != null;

            for (int i = 0; i < 80; i++)
            {
                if (await Task.Run(() => IsBackendAlive())) return true;
                if (_serverProc != null && _serverProc.HasExited) return false;
                await Task.Delay(120);
            }
            return false;
        }

        private void ShutdownBackendIfOwned()
        {
            if (!_ownsServer || _serverProc == null) return;
            try
            {
                if (!_serverProc.HasExited)
                {
                    _serverProc.Kill();
                }
            }
            catch { }
        }
    }

    static class Program
    {
        private static string GetMutexName(string appRoot)
        {
            using (var sha = SHA256.Create())
            {
                var bytes = Encoding.UTF8.GetBytes(appRoot.ToUpperInvariant());
                return "Local\\ZaiLaoApp_NativeShell_" + BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
            }
        }

        [STAThread]
        static void Main(string[] args)
        {
            string appRoot = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
            // A preview must never open the installed edition's personal library.
            bool preview = File.Exists(Path.Combine(appRoot, "preview.local"));
            string dataRoot = preview ? Path.Combine(appRoot, "..", "data")
                                      : Environment.GetEnvironmentVariable("FUYAN_DATA");
            if (string.IsNullOrEmpty(dataRoot))
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                dataRoot = Path.Combine(appData, "fuyan");
            }
            dataRoot = Path.GetFullPath(dataRoot).TrimEnd(Path.DirectorySeparatorChar);
            bool createdNew;
            using (var mutex = new Mutex(true, GetMutexName(appRoot), out createdNew))
            {
                if (!createdNew)
                {
                    BringExistingToFront();
                    return;
                }

                try { NativeMethods.SetCurrentProcessExplicitAppUserModelID("ZaiLao.App"); } catch { }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                int port = preview ? 56219 : 5279;
                for (int i = 0; i < args.Length - 1; i++)
                {
                    if (args[i] == "--port")
                    {
                        int parsed;
                        if (int.TryParse(args[i + 1], out parsed) && parsed > 0) port = parsed;
                    }
                }

                Application.Run(new MainForm(appRoot, dataRoot, port));
            }
        }

        private static void BringExistingToFront()
        {
            try
            {
                using (var self = Process.GetCurrentProcess())
                {
                    foreach (var p in Process.GetProcessesByName(self.ProcessName))
                    {
                        using (p)
                        {
                            if (p.Id == self.Id) continue;
                            try
                            {
                                if (!string.Equals(p.MainModule.FileName, Application.ExecutablePath,
                                    StringComparison.OrdinalIgnoreCase)) continue;
                                IntPtr h = p.MainWindowHandle;
                                if (h == IntPtr.Zero) continue;
                                if (NativeMethods.IsIconic(h)) NativeMethods.ShowWindow(h, NativeMethods.SW_RESTORE);
                                NativeMethods.SetForegroundWindow(h);
                                return;
                            }
                            catch { }
                        }
                    }
                }
            }
            catch { }
        }
    }
}
