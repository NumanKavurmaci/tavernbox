// Tavernbox.exe: what the host double-clicks. It has the game's icon, opens no
// console window, finds Node.js (or installs it, when the host agrees) and starts
// apps/host/src/main.mjs, which does everything else.
//
// The program next to README.md is built from this file. To build it again on
// Windows, with the compiler that comes with it, in this folder:
//
//   %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /optimize
//     /win32icon:..\page\tavernbox.ico /win32manifest:Tavernbox.manifest /out:..\..\..\Tavernbox.exe Tavernbox.cs
//
// That compiler knows C# 5, so newer syntax does not work here.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Tavernbox")]
[assembly: AssemblyProduct("Tavernbox")]
[assembly: AssemblyDescription("Tavernbox")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Tavernbox
{
    const string Name = "Tavernbox";
    const int OldestNode = 22;
    const string NodePage = "https://nodejs.org/en/download";

    static bool turkish = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "tr";

    /// <summary>The language the host chose in the panel; before that, the one Windows speaks.</summary>
    static void ReadLanguage(string settings)
    {
        if (!File.Exists(settings)) return;
        Match chosen = Regex.Match(File.ReadAllText(settings), @"^\s*(?:export\s+)?GAME_LANGUAGE\s*=\s*[""'`]?(tr|en)\b", RegexOptions.Multiline | RegexOptions.IgnoreCase);
        if (chosen.Success) turkish = chosen.Groups[1].Value.ToLowerInvariant() == "tr";
    }

    static string Say(string inTurkish, string inEnglish)
    {
        return turkish ? inTurkish : inEnglish;
    }

    static string Failed()
    {
        return Say("Tavernbox açılamadı. Bilgisayarı yeniden başlatıp bir daha dene.", "Tavernbox could not be opened. Restart the computer and try again.");
    }

    /// <summary>What a program printed, and how it ended.</summary>
    class Result
    {
        public int Code;
        public string Output;
        public string Errors;
    }

    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int processId);

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            return Start(AppDomain.CurrentDomain.BaseDirectory, args);
        }
        catch (Exception error)
        {
            Tell(Failed() + "\n\n" + Say("Ayrıntı: ", "Details: ") + error.Message, MessageBoxIcon.Warning);
            return 1;
        }
    }

    static int Start(string root, string[] args)
    {
        ReadLanguage(Path.Combine(root, ".env"));
        if (args.Length == 2 && args[0] == "--confirm-closing")
        {
            turkish = args[1] == "tr";
            return ConfirmClosing(root);
        }
        string script = Path.Combine(root, "apps", "host", "src", "main.mjs");
        if (!File.Exists(script))
        {
            Tell(Say(
                "Oyunun dosyaları bulunamadı.\n\nTavernbox, oyunun klasöründe durmalı. Oyunu sıkıştırılmış bir dosyayla aldıysan önce bütün klasörü çıkar. Masaüstünden açmak istersen oyundaki “Masaüstüne kısayol” düğmesini kullan.",
                "The game’s files were not found.\n\nTavernbox has to stay in the game’s folder. If you got the game as a compressed file, extract the whole folder first. To open it from the desktop, use the “Desktop shortcut” button in the game’s box."), MessageBoxIcon.Information);
            return 1;
        }
        string node = FindNode(root);
        if (node == null)
        {
            using (var welcome = new Welcome(root)) welcome.ShowDialog();
            node = FindNode(root);
            if (node == null) return 1;
        }
        // The window that the panel opens may come to the front although another program opens it.
        AllowSetForegroundWindow(-1);
        Result result = Run(node, new[] { script }.Concat(args), root, Timeout.Infinite);
        if (result.Code != 0) Tell(Or(result.Errors, Failed()), MessageBoxIcon.Warning);
        else if (result.Output != "") Tell(result.Output, MessageBoxIcon.Information);
        return result.Code;
    }

    /// <summary>The panel asks this when its window was closed while the table is open. 0 is yes, 2 is no.</summary>
    static int ConfirmClosing(string root)
    {
        using (var question = new Box(
            root,
            Say("Masa hâlâ açık", "The table is still open"),
            Say(
                "Bu ekranı kapatmak sunucuyu sonlandıracaktır, onaylıyor musunuz?\n\nÖnce oyun kaydedilir ve yedeği alınır. Bağlı oyuncular oyundan düşer. Hayır derseniz ekran yeniden açılır.",
                "Closing this window will shut down the server. Are you sure?\n\nThe game is saved and backed up first. Connected players are dropped. If you choose No, the window opens again."),
            Say("Evet", "Yes"),
            Say("Hayır", "No")))
        {
            // It is asked by a program in the background, so it would open behind the others.
            question.TopMost = true;
            question.Shown += (sender, e) => question.Activate();
            question.Yes.DialogResult = DialogResult.Yes;
            question.ActiveControl = question.No;
            return question.ShowDialog() == DialogResult.Yes ? 0 : 2;
        }
    }

    static string Or(string text, string other)
    {
        return text == "" ? other : text;
    }

    static void Tell(string text, MessageBoxIcon icon)
    {
        MessageBox.Show(text, Name, MessageBoxButtons.OK, icon);
    }

    /* ------------------------------ Node.js ------------------------------ */

    /// <summary>The Node.js that comes with the package for players, otherwise the first one on this computer that is new enough, or null.</summary>
    static string FindNode(string root)
    {
        string own = Path.Combine(root, "runtime", "node.exe");
        if (File.Exists(own)) return own;
        // A program installed just now is in the settings of Windows, not yet in those this program was started with.
        var paths = new[] { EnvironmentVariableTarget.Process, EnvironmentVariableTarget.Machine, EnvironmentVariableTarget.User }
            .SelectMany(target => (Environment.GetEnvironmentVariable("PATH", target) ?? "").Split(';'));
        var programs = new[] { "ProgramW6432", "ProgramFiles" }
            .Select(name => Environment.GetEnvironmentVariable(name))
            .Where(folder => !string.IsNullOrEmpty(folder))
            .Select(folder => folder + "\\nodejs");
        return paths.Concat(programs)
            .Select(folder => Environment.ExpandEnvironmentVariables(folder.Trim().Trim('"')))
            .Where(folder => folder != "" && folder.IndexOfAny(Path.GetInvalidPathChars()) < 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(folder => Path.Combine(folder, "node.exe"))
            .FirstOrDefault(path => File.Exists(path) && IsNewEnough(path));
    }

    static bool IsNewEnough(string node)
    {
        try
        {
            int major;
            return int.TryParse(Run(node, new[] { "-p", "process.versions.node.split('.')[0]" }, null, 15000).Output, out major) && major >= OldestNode;
        }
        catch (Win32Exception)
        {
            return false;
        }
    }

    static bool InstallNode(string root)
    {
        try
        {
            Run("winget.exe", new[] { "install", "--id", "OpenJS.NodeJS.LTS", "--exact", "--source", "winget", "--silent", "--disable-interactivity", "--accept-source-agreements", "--accept-package-agreements" }, null, 15 * 60 * 1000);
        }
        catch (Win32Exception)
        {
            // This Windows has no winget.
        }
        return FindNode(root) != null;
    }

    /* ------------------------------ programs ------------------------------ */

    /// <summary>Runs a program without a window. The programs it leaves running are not waited for.</summary>
    static Result Run(string file, IEnumerable<string> args, string folder, int timeoutMs)
    {
        var output = new StringBuilder();
        var errors = new StringBuilder();
        using (var process = new Process())
        {
            process.StartInfo = new ProcessStartInfo(file, string.Join(" ", args.Select(Quoted)))
            {
                WorkingDirectory = folder ?? "",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };
            var ended = new CountdownEvent(2);
            process.OutputDataReceived += (sender, line) => Collect(output, line.Data, ended);
            process.ErrorDataReceived += (sender, line) => Collect(errors, line.Data, ended);
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            if (!process.WaitForExit(timeoutMs))
            {
                process.Kill();
                return new Result { Code = -1, Output = "", Errors = "" };
            }
            // The last lines can arrive just after the end.
            ended.Wait(1000);
            lock (output) lock (errors) return new Result { Code = process.ExitCode, Output = output.ToString().Trim(), Errors = errors.ToString().Trim() };
        }
    }

    static void Collect(StringBuilder text, string line, CountdownEvent ended)
    {
        if (line == null) ended.Signal();
        else lock (text) text.AppendLine(line);
    }

    /// <summary>One argument, as Windows programs read their command line.</summary>
    static string Quoted(string argument)
    {
        if (argument != "" && argument.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return argument;
        var text = new StringBuilder("\"");
        int slashes = 0;
        foreach (char letter in argument)
        {
            if (letter == '\\')
            {
                slashes += 1;
                continue;
            }
            text.Append('\\', letter == '"' ? slashes * 2 + 1 : slashes).Append(letter);
            slashes = 0;
        }
        return text.Append('\\', slashes * 2).Append('"').ToString();
    }

    /* ------------------------------ windows ------------------------------ */

    /// <summary>A small window in the colours of the game: its icon, a title, a text and two buttons.</summary>
    class Box : Form
    {
        public readonly Label Help = new Label();
        public readonly ProgressBar Progress = new ProgressBar { Style = ProgressBarStyle.Marquee, Bounds = new Rectangle(108, 180, 348, 8), Visible = false };
        public readonly Button Yes = new Button();
        public readonly Button No = new Button();

        public Box(string root, string title, string help, string yes, string no)
        {
            string iconFile = Path.Combine(root, "apps", "host", "page", "tavernbox.ico");
            SuspendLayout();
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(480, 256);
            Text = Tavernbox.Name;
            Font = new Font("Segoe UI", 10);
            BackColor = Color.FromArgb(0x17, 0x16, 0x1c);
            ForeColor = Color.FromArgb(0xec, 0xe6, 0xda);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MinimizeBox = MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            Icon = new Icon(iconFile);

            var picture = new PictureBox { Image = new Icon(iconFile, 128, 128).ToBitmap(), SizeMode = PictureBoxSizeMode.Zoom, Bounds = new Rectangle(24, 24, 64, 64) };
            var heading = new Label { Text = title, Font = new Font("Georgia", 16, FontStyle.Bold), ForeColor = Color.FromArgb(0xe9, 0xc0, 0x74), Bounds = new Rectangle(106, 20, 350, 36) };
            Help.Text = help;
            Help.Bounds = new Rectangle(108, 60, 348, 118);
            Prepare(Yes, yes, new Rectangle(196, 200, 150, 36), Color.FromArgb(0xd4, 0xa8, 0x57), Color.FromArgb(0x1c, 0x16, 0x0a));
            Prepare(No, no, new Rectangle(356, 200, 100, 36), Color.FromArgb(0x2a, 0x28, 0x33), ForeColor);
            No.DialogResult = DialogResult.No;
            CancelButton = No;
            Controls.AddRange(new Control[] { Yes, No, picture, heading, Help, Progress });
            ResumeLayout(false);
        }

        static void Prepare(Button button, string text, Rectangle bounds, Color back, Color fore)
        {
            button.Text = text;
            button.Bounds = bounds;
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderSize = 0;
            button.BackColor = back;
            button.ForeColor = fore;
        }
    }

    /// <summary>The first time: asks before installing Node.js, and shows that it is being installed.</summary>
    class Welcome : Box
    {
        readonly string root;
        bool busy;

        public Welcome(string root)
            : base(
                root,
                Say("Tavernbox’a hoş geldin", "Welcome to Tavernbox"),
                Say("Oyunun çalışması için ücretsiz Node.js programı gerekiyor. İzin verirsen şimdi kurulur; Windows onay isteyebilir.", "The game needs a free program called Node.js. With your permission it is installed now; Windows may ask you to confirm."),
                Say("Kur ve başlat", "Install and start"),
                Say("Vazgeç", "Cancel"))
        {
            this.root = root;
            AcceptButton = Yes;
            Yes.Click += (sender, e) => Install();
            FormClosing += (sender, e) => e.Cancel = busy;
        }

        void Install()
        {
            busy = true;
            Progress.Visible = true;
            Yes.Enabled = No.Enabled = false;
            Help.Text = Say("Node.js kuruluyor. Birkaç dakika sürebilir.", "Installing Node.js. This can take a few minutes.");
            var worker = new BackgroundWorker();
            worker.DoWork += (sender, e) => e.Result = InstallNode(root);
            worker.RunWorkerCompleted += (sender, e) =>
            {
                busy = false;
                if (e.Error == null && (bool)e.Result)
                {
                    Close();
                    return;
                }
                Progress.Visible = false;
                No.Enabled = true;
                No.Text = Say("Kapat", "Close");
                Yes.Visible = false;
                Help.Text = Say("Node.js kendiliğinden kurulamadı. Açılan sayfadan LTS sürümünü indirip kur, sonra Tavernbox’a yeniden çift tıkla.", "Node.js could not be installed automatically. Download and install the LTS version from the page that opens, then double-click Tavernbox again.");
                Process.Start(NodePage);
            };
            worker.RunWorkerAsync();
        }
    }
}
