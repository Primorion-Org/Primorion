/**
 * Whether the account of Google really works for the Primorion. A file with the right name proves nothing: the only answer
 * that counts is the one of `agy` in the closed folder where it will work. Nothing that it writes leaves this file: what
 * comes out are names chosen here, sizes and codes.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { wslName, wslTarget } from "../codex/wsl.ts";
import { reducedEnvironment, type SupervisedResult } from "../supervisor/supervisor.ts";
import { sandboxed, superviseGemini } from "./gemini-cli.ts";

/** `old`: only the file of before 1.6 is there. `silent`: no answer in time. `closed`: the protection did not open. `service`: it opened, and Google did not answer. */
export type AccountState = "connected" | "signin" | "old" | "silent" | "service" | "closed";
export type Account = Readonly<{ state: AccountState; detail: string }>;
type More = Readonly<{ signal?: AbortSignal; timeoutMs?: number }>;

const BUTTON = "pelo botão “Entrar na conta”";
async function apart<T>(work: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = mkdtempSync(path.join(tmpdir(), "harness-gemini-conta-"));
  try { return await work(cwd); } finally { try { rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* temp folder */ } }
}
function read(result: SupervisedResult, seconds: number): Account {
  const text = `${result.stdout}\n${result.stderr}`;
  if (result.status === "timeout") return { state: "silent", detail: `O programa do Google abriu e não respondeu em ${seconds} segundos.` };
  if (result.status !== "exited") return { state: "closed", detail: "O isolamento não iniciou." };
  if (result.exitCode === 0 && /gemini/i.test(result.stdout)) return { state: "connected", detail: "" };
  if (/^bwrap:|bwrap not found|work folder h|unshare|setpriv|discos do Windows/m.test(result.stderr) || result.exitCode === 96 || result.exitCode === 97) return { state: "closed", detail: `O isolamento não iniciou.${/bwrap not found/.test(result.stderr) ? " Falta o bubblewrap no Ubuntu: no Diagnóstico, clique em “Resolver”." : ""}` };
  // Without the network it also asks for the account: entering again would not solve that.
  if (/sign.?in|log.?in|authentication required/i.test(text) && !/x509|no such host|dial tcp|network is unreachable/i.test(text)) return { state: "signin", detail: `Entre na conta do Google ${BUTTON}.` };
  const why = /x509|certificate/i.test(text) ? "O certificado da conexão foi recusado." : /no such host|lookup/i.test(text) ? "O Ubuntu não achou o endereço do Google." : /dial|network|connection|unreachable|proxy/i.test(text) ? "A conexão falhou." : `O programa saiu com código ${result.exitCode}.`;
  return { state: "service", detail: `O Google não respondeu. ${why}` };
}
/** The files of the account that entered in the closed folder, with their sizes. */
const entered = async (executable: string, cwd: string, signal?: AbortSignal) => (await superviseGemini(sandboxed({ executable, cwd, writes: false, args: ["/bin/sh", "-c", 'cd "$HOME/.gemini/antigravity-cli" && for f in antigravity-oauth-token*; do [ -f "$f" ] && stat -c "%n %s" "$f"; done'], timeoutMs: 60_000, ...(signal ? { signal } : {}) }, true))).stdout.split(/\r?\n/).filter(l => /^antigravity-oauth-token[a-z-]* \d+$/.test(l));
const isOld = (files: readonly string[]) => files.length === 1 && files[0]!.startsWith("antigravity-oauth-token ");

/** Free of quota: the list of models only comes to who is signed in. */
export const askAccount = (executable: string, { signal, timeoutMs = 60_000 }: More = {}): Promise<Account> => apart(async cwd => {
  const said = read(await superviseGemini(sandboxed({ executable, cwd, writes: false, args: ["models"], timeoutMs, ...(signal ? { signal } : {}) })), Math.round(timeoutMs / 1000));
  return said.state === "signin" && isOld(await entered(executable, cwd, signal)) ? { state: "old", detail: `A conta guardada aqui é de uma versão antiga do programa do Google. Entre na conta de novo ${BUTTON}.` } : said;
});

/** Only fixed names, sizes, codes and counts. What `agy` writes goes to nowhere. */
const OUTSIDE = `own="$HOME/.gemini/antigravity-cli"; agy=$1
yes() { [ -n "$1" ] && echo sim || echo não; }
echo "programa do Google: $(timeout 20 "$agy" --version 2>/dev/null </dev/null | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+' | head -n 1)"
echo "usuário administrador: $([ "$(id -u)" = 0 ] && echo sim || echo não). Chaveiro da sessão: $(yes "$DBUS_SESSION_BUS_ADDRESS"). Tela no Linux: $(yes "$DISPLAY$WAYLAND_DISPLAY")"
for f in antigravity-oauth-token antigravity-oauth-token-unified antigravity-oauth-token-unified-session; do
  if [ -f "$own/$f" ]; then echo "$f: $(stat -c '%s bytes, permissão %a, de' "$own/$f") $(date -r "$own/$f" '+%d/%m %H:%M')"; else echo "$f: não existe"; fi
done
# Only names made of these words: a name of a person never goes.
echo "outros arquivos da conta: $(ls -A "$own" "$HOME/.gemini" "$HOME/.config/antigravity" 2>/dev/null | grep -v '^antigravity-oauth-token' | grep -xE '(antigravity|google|gemini|oauth|auth|tokens?|creds?|credentials?|accounts?|sessions?|user|scope|installation|id|settings?|config|state|json|[._-])+' | sort -u | tr '\\n' ' ')"
ends() { timeout 60 env "$@" "$agy" models </dev/null >/dev/null 2>&1; echo $?; }
echo "fora da área fechada, como ele vem: código $(ends PRIMORION=1)"
echo "fora da área fechada, pedindo o arquivo: código $(ends AGY_CLI_FORCE_FILE_TOKEN_STORAGE=true)"
l=$(ls -t "$own"/log/cli-*.log 2>/dev/null | head -n 1)
[ -n "$l" ] && echo "último registro dele: chaveiro falhou $(grep -c 'from keyring, falling back' "$l") vez"
exit 0
`;
const WORDS: Readonly<Record<AccountState, string>> = { connected: "conectada", signin: "pediu para entrar na conta", old: "pediu para entrar na conta", silent: "não respondeu em 60 segundos", service: "abriu, e o Google não respondeu", closed: "a proteção não abriu" };
type Facts = Readonly<{ inside: AccountState; plain: number; file: number; stored: "new" | "old" | "none" }>;
/** One phrase, that says whose problem it is. */
export function concludes({ inside, plain, file, stored }: Facts): string {
  if (inside === "connected") return "a conta está conectada e o Primorion consegue usar.";
  if (inside === "closed") return "a proteção que separa a IA dos seus arquivos não abriu. Não é a conta nem a internet.";
  if (file < 0) return `não consegui olhar fora da área fechada. Dentro dela, ${WORDS[inside]}.`;
  if (plain === 124 && file === 124) return "o programa do Google não responde, nem fora do Primorion.";
  if (stored === "old") return "só há a conta de uma versão antiga do programa do Google. É preciso entrar de novo.";
  if (file === 0) return inside === "signin" || inside === "old" ? "a conta funciona fora da área fechada e não funciona dentro. É defeito do Primorion." : "a conta funciona fora da área fechada, e dentro dela o Google não responde. O problema é a área fechada.";
  if (plain === 0) return "a conta está no chaveiro do Linux, e não no arquivo que o Primorion usa. É preciso entrar de novo pelo Primorion.";
  if (stored === "none") return "o programa do Google não guardou nenhuma conta. A entrada não terminou.";
  return inside === "service" || inside === "silent" ? "o Google não respondeu, nem fora do Primorion." : "o programa do Google recusa a conta guardada, também fora do Primorion.";
}
/** What to copy when the account does not stay connected. */
export const accountReport = (executable: string, { signal }: More = {}): Promise<readonly string[]> => apart(async cwd => {
  const target = wslTarget(executable), more = signal ? { signal } : {};
  const outside = (await superviseGemini({ file: target ? wslName({ ...target, file: "/bin/sh" }) : "/bin/sh", args: ["-c", OUTSIDE, "sh", target?.file ?? executable], cwd, env: reducedEnvironment(), timeoutMs: 180_000, ...more })).stdout.split(/\r?\n/).filter(Boolean);
  const said = await askAccount(executable, more), files = await entered(executable, cwd, signal), code = (which: string) => Number(outside.find(l => l.includes(which))?.match(/código (\d+)/)?.[1] ?? -1);
  const has = (name: string) => outside.some(l => new RegExp(`^${name}: [1-9]\\d* bytes`).test(l));
  return [...(outside.length ? outside : ["fora da área fechada: não consegui olhar"]), `dentro da área fechada: ${WORDS[said.state]}${said.state === "service" ? ` (${said.detail.replace("O Google não respondeu. ", "")})` : ""}`, `arquivos que entraram: ${files.join(", ") || "nenhum"}`,
    `Conclusão: ${concludes({ inside: said.state, plain: code("como ele vem"), file: code("pedindo o arquivo"), stored: has("antigravity-oauth-token-unified") ? "new" : has("antigravity-oauth-token") ? "old" : "none" })}`];
});
