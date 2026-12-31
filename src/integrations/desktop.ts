/** Opens a project folder in the operator's own programs. Fixed programs only; the folder is always one already registered. */
import { execFile, spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { reducedEnvironment } from "../execution/supervisor/supervisor.ts";

export type OpenIn = "editor" | "terminal" | "folder";
type Launch = Readonly<{ file: string; args: readonly string[] }>;
type Lookup = Readonly<{ platform: NodeJS.Platform; env: NodeJS.ProcessEnv; isFile: (file: string) => boolean }>;
/** The programs of the Microsoft Store are only names in this folder: Windows opens them, and refuses to say what they are. */
const STORE = /[\\/]Microsoft[\\/]WindowsApps$/i;
const listed = (file: string) => { const dir = path.dirname(file), name = path.basename(file).toLowerCase(); try { return STORE.test(dir) && readdirSync(dir).some(n => n.toLowerCase() === name); } catch { return false; } };
const real: Lookup = { platform: process.platform, env: process.env, isFile: file => { try { return statSync(file).isFile(); } catch { return listed(file); } } };

/** What to start, or null when no known program was found. Nothing goes through a shell. */
export function launchFor(target: OpenIn, folder: string, { platform, env, isFile }: Lookup = real, file = folder): Launch | null {
  const windows = platform === "win32", join = windows ? path.win32.join : path.posix.join;
  const folders = (env.PATH ?? env.Path ?? "").split(windows ? ";" : ":").filter(windows ? path.win32.isAbsolute : path.posix.isAbsolute);
  // A program inside the project being opened could be one that an agent wrote.
  const mine = (dir: string) => { const way = (windows ? path.win32 : path.posix).relative(folder, dir); return !way.startsWith("..") && !(windows ? path.win32 : path.posix).isAbsolute(way); };
  const locate = (...names: string[]) => { for (const name of names) for (const dir of folders) if (!mine(dir) && isFile(join(dir, name))) return join(dir, name); return null; };
  if (windows) {
    const system = join(env.SystemRoot ?? "C:\\Windows", "System32");
    if (target === "folder") return { file: join(env.SystemRoot ?? "C:\\Windows", "explorer.exe"), args: [folder] };
    if (target === "terminal") {
      // The Windows Terminal, when it is there. A program that Windows started may not have its folder in the PATH.
      const store = env.LOCALAPPDATA ? join(env.LOCALAPPDATA, "Microsoft", "WindowsApps", "wt.exe") : "", modern = locate("wt.exe") ?? (store && !mine(path.win32.dirname(store)) && isFile(store) ? store : null);
      // conhost gives PowerShell a window of its own; the folder comes from the working directory.
      return modern ? { file: modern, args: ["-d", folder] } : { file: join(system, "conhost.exe"), args: [join(system, "WindowsPowerShell", "v1.0", "powershell.exe"), "-NoLogo"] };
    }
    // `code` on the PATH is a script beside the program, and scripts would need a shell.
    const script = locate("code.cmd");
    const known = [...(script ? [join(path.win32.dirname(script), "..", "Code.exe")] : []), ...[env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs"), env.ProgramFiles].filter(Boolean).map(base => join(base!, "Microsoft VS Code", "Code.exe"))];
    const code = known.find(isFile);
    return code ? { file: code, args: [file] } : null;
  }
  if (target === "folder") { const file = locate(platform === "darwin" ? "open" : "xdg-open"); return !file ? null : { file, args: [folder] }; }
  if (target === "terminal") { const file = platform === "darwin" ? locate("open") : locate("x-terminal-emulator", "gnome-terminal", "konsole", "xterm"); return !file ? null : { file, args: platform === "darwin" ? ["-a", "Terminal", folder] : [] }; }
  const code = locate("code");
  return !code ? null : { file: code, args: [file] };
}
/** `file` is what the editor opens in place of the folder: a workspace. */
export function openIn(target: OpenIn, folder: string, file?: string): Promise<boolean> {
  const launch = launchFor(target, folder, real, file);
  if (!launch) return Promise.resolve(false);
  // The Windows Terminal can be there and not open. Then the one that comes with every Windows does.
  const plain = target === "terminal" && /wt\.exe$/i.test(launch.file) ? launchFor(target, folder, { ...real, isFile: () => false }) : null;
  return start(launch, folder).then(ok => ok || !plain ? ok : start(plain, folder));
}
function start(launch: Launch, folder: string): Promise<boolean> {
  return new Promise(done => {
    const child = spawn(launch.file, [...launch.args], { cwd: folder, detached: true, stdio: "ignore", env: reducedEnvironment(), windowsHide: false });
    child.once("error", () => done(false));
    child.once("spawn", () => { child.unref(); done(true); });
  });
}

/**
 * The folder window of the Explorer, with address bar, search and favourites. .NET Framework only offers the old
 * tree, so this asks Windows directly. C# 5, the one Windows PowerShell compiles. The unused members keep the order
 * of the interface, which is what Windows goes by.
 */
export const FOLDER_WINDOW = `using System;
using System.Runtime.InteropServices;
[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellItem { void BindToHandler(); void GetParent(); void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); }
[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IFileDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex(); void Advise(); void Unadvise();
  void SetOptions(uint options); void GetOptions(out uint options);
  void SetDefaultFolder(IShellItem item); void SetFolder(IShellItem item); void GetFolder(); void GetCurrentSelection();
  void SetFileName(); void GetFileName();
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
  void SetFileNameLabel(); void GetResult(out IShellItem item);
}
[ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] public class FileOpenDialog { }
public static class FolderWindow {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid kind, out IShellItem item);
  public static string Choose(IntPtr owner, string start) {
    SetProcessDPIAware();
    IFileDialog window = (IFileDialog)new FileOpenDialog();
    uint options; window.GetOptions(out options); window.SetOptions(options | 0x20 | 0x40);
    window.SetTitle("Escolha a pasta"); window.SetOkButtonLabel("Usar esta pasta");
    Guid kind = typeof(IShellItem).GUID; IShellItem item;
    if (!String.IsNullOrEmpty(start) && SHCreateItemFromParsingName(start, IntPtr.Zero, ref kind, out item) == 0) window.SetFolder(item);
    int answer = window.Show(owner);
    if (answer == unchecked((int)0x800704C7)) return "";
    Marshal.ThrowExceptionForHR(answer);
    string path; window.GetResult(out item); item.GetDisplayName(0x80058000, out path);
    return path;
  }
}`;
/** The operator's own folder window. A path when one was chosen, null when it was closed, undefined when it cannot open. */
export function chooseFolder(start: string, platform = process.platform): Promise<string | null | undefined> {
  if (platform !== "win32") return Promise.resolve(undefined);
  const powershell = path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  // The start folder travels as data in the environment, never as part of the script.
  const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
try {
  Add-Type -TypeDefinition @'
${FOLDER_WINDOW}
'@
  [Console]::Out.Write([FolderWindow]::Choose($owner.Handle, [string]$env:HARNESS_PASTA))
} catch {
  $window = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Escolha a pasta'; ShowNewFolderButton = $true; SelectedPath = [string]$env:HARNESS_PASTA }
  if ($window.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($window.SelectedPath) }
}`;
  return new Promise(done => {
    execFile(powershell, ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { env: { ...reducedEnvironment(), HARNESS_PASTA: start }, windowsHide: true, timeout: 10 * 60_000, encoding: "utf8" },
      (error, stdout) => done(error ? undefined : stdout.trim() || null));
  });
}
