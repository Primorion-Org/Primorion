/**
 * The password of a database goes from the memory of the server straight to the safe of the system, in the entry that the DBFlux reads.
 * It never goes in an argument of a program (anyone could list them), in a file, or back to whoever asked.
 *
 * The entry, read in the code of the DBFlux 0.13.1 (`dbflux_core/src/storage/secrets.rs`, crate `keyring` 3, "windows-native"):
 *   service `dbflux`, user `dbflux:conn:<id of the profile>`.
 *   Windows: a generic credential (CRED_TYPE_GENERIC, CRED_PERSIST_ENTERPRISE) whose target is `<user>.<service>`, that is
 *   `dbflux:conn:<id>.dbflux`, user name `dbflux:conn:<id>`, and the password as UTF-16LE with no ending zero.
 *   Linux: Secret Service, attributes service, username, target=default, application=rust-keyring.
 * The proof that it was written right is the test that follows: the DBFlux itself connects with it.
 */
import { spawn } from "node:child_process";
import path from "node:path";

export class VaultError extends Error {}
export type Vault = Readonly<{
  /** Keeps (or replaces) the password of this profile. */ keep: (profileId: string, password: string) => Promise<void>;
  /** Takes it. No entry is not an error. */ forget: (profileId: string) => Promise<void>;
}>;
const SERVICE = "dbflux";
export const entryOf = (profileId: string) => `dbflux:conn:${profileId}`;
/** Windows refuses a credential of more than 2560 bytes: 1280 letters in UTF-16. */
export const MAX_PASSWORD = 1000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Runs a program, gives it `input` and nothing else. What it says is never shown: only whether it ended well. */
function run(file: string, args: readonly string[], input: string, env: NodeJS.ProcessEnv): Promise<Readonly<{ code: number | null; out: string }>> {
  return new Promise(done => {
    const child = spawn(file, [...args], { env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    let out = ""; const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout.on("data", (d: Buffer) => { if (out.length < 200) out += d.toString("utf8"); });
    child.on("error", () => { clearTimeout(timer); done({ code: null, out: "" }); });
    child.on("close", code => { clearTimeout(timer); done({ code, out }); });
    child.stdin.on("error", () => { /* the end tells */ });
    child.stdin.end(input);
  });
}

/**
 * The script that speaks to the Credential Manager. It has no secret in it: what to keep comes by the input, as one line of JSON in base64.
 * It answers one word and nothing else.
 */
const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class PrimorionCofre {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL { public uint Flags; public uint Type; public string TargetName; public string Comment; public long LastWritten; public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist; public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CredWriteW(ref CREDENTIAL credential, uint flags);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CredDeleteW(string target, uint type, uint flags);
  public static int Keep(string target, string user, string comment, byte[] blob) {
    IntPtr memory = Marshal.AllocHGlobal(blob.Length == 0 ? 1 : blob.Length);
    try {
      Marshal.Copy(blob, 0, memory, blob.Length);
      CREDENTIAL c = new CREDENTIAL(); c.Type = 1; c.TargetName = target; c.Comment = comment; c.CredentialBlobSize = (uint)blob.Length; c.CredentialBlob = memory; c.Persist = 3; c.TargetAlias = ""; c.UserName = user;
      return CredWriteW(ref c, 0) ? 0 : Marshal.GetLastWin32Error();
    } finally { for (int i = 0; i < blob.Length; i++) Marshal.WriteByte(memory, i, 0); Marshal.FreeHGlobal(memory); Array.Clear(blob, 0, blob.Length); }
  }
  public static int Forget(string target) { if (CredDeleteW(target, 1, 0)) return 0; int e = Marshal.GetLastWin32Error(); return e == 1168 ? 0 : e; }
}
'@
$line = [Console]::In.ReadToEnd().Trim()
$asked = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
if ($asked.way -eq 'keep') { $code = [PrimorionCofre]::Keep($asked.target, $asked.user, $asked.comment, [Text.Encoding]::Unicode.GetBytes([string]$asked.secret)) }
elseif ($asked.way -eq 'forget') { $code = [PrimorionCofre]::Forget($asked.target) }
else { $code = -1 }
$asked = $null; $line = $null
if ($code -eq 0) { [Console]::Out.Write('feito') } else { [Console]::Out.Write('falhou ' + $code) }
`;
export const windowsScript = () => WINDOWS_SCRIPT;

/** What a helper program needs to run, and nothing of the rest that the Primorion has in its own variables. */
function quiet(env: NodeJS.ProcessEnv, keys: readonly string[]): NodeJS.ProcessEnv {
  return Object.fromEntries(keys.flatMap(k => env[k] === undefined ? [] : [[k, env[k]]]));
}

/** `runner` is for the tests: what would be run, with which arguments and which input. */
export function systemVault(env: NodeJS.ProcessEnv = process.env, platform = process.platform, runner: typeof run = run): Vault {
  const checked = (profileId: string) => { if (!ID.test(profileId)) throw new VaultError("Identificador de conexão inválido."); return entryOf(profileId); };
  if (platform === "win32") {
    const powershell = path.win32.join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(WINDOWS_SCRIPT, "utf16le").toString("base64")];
    const ask = async (asked: object, failed: string) => {
      const { code, out } = await runner(powershell, args, `${Buffer.from(JSON.stringify(asked), "utf8").toString("base64")}\n`, quiet(env, ["SystemRoot", "windir", "SystemDrive", "USERPROFILE", "USERNAME", "USERDOMAIN", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "PATH", "PATHEXT", "ComSpec", "PSModulePath", "ProgramFiles", "ProgramData"]));
      if (code !== 0 || out.trim() !== "feito") throw new VaultError(failed);
    };
    return {
      keep: async (id, password) => { const user = checked(id); return ask({ way: "keep", target: `${user}.${SERVICE}`, user, comment: `${user}@${SERVICE}:${user}.${SERVICE} (Primorion, para o DBFlux)`, secret: password }, "O Windows não guardou a senha no cofre dele (Gerenciador de Credenciais). Nada ficou guardado."); },
      forget: async id => { const user = checked(id); return ask({ way: "forget", target: `${user}.${SERVICE}` }, "O Windows não tirou a senha do cofre dele. Tire à mão, no Gerenciador de Credenciais: procure por “dbflux:conn”."); },
    };
  }
  if (platform === "linux") {
    const mine = quiet(env, ["HOME", "PATH", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "DISPLAY", "WAYLAND_DISPLAY", "LANG"]);
    return {
      keep: async (id, password) => { const user = checked(id), { code } = await runner("secret-tool", ["store", `--label=DBFlux ${user}`, "service", SERVICE, "username", user, "target", "default", "application", "rust-keyring"], password, mine); if (code !== 0) throw new VaultError("O cofre de senhas do sistema não guardou a senha (falta o programa secret-tool, ou o cofre está trancado). Nada ficou guardado."); },
      forget: async id => { const user = checked(id), { code } = await runner("secret-tool", ["clear", "service", SERVICE, "username", user], "", mine); if (code !== 0 && code !== 1) throw new VaultError("O cofre de senhas do sistema não tirou a senha."); },
    };
  }
  const none = async () => { throw new VaultError("Neste sistema o Primorion ainda não sabe guardar a senha no cofre que o DBFlux lê. Funciona no Windows."); };
  return { keep: none, forget: none };
}
