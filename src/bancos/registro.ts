/**
 * What each AI asked of a database, kept beside the data of the Primorion: the tool, the table, the names of the columns, how many rows
 * came and how long it took. Never the rows, and never the values of a filter: a filter may carry the very data that is being hidden.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export type Entry = Readonly<{
  at: number; chat: string; connection: string; tool: string;
  /** Names only: table, columns, what was filtered by. */ asked: Readonly<Record<string, unknown>>;
  outcome: "feito" | "recusado" | "falhou"; /** For a refusal: the reason, as the AI heard it. */ why?: string;
  rows: number | null; ms: number; masked?: readonly string[]; cut?: boolean;
}>;
export const logFile = (folder: string) => path.join(folder, "bancos-registro.jsonl");
const MAX = 2_000_000;

export function record(folder: string, entry: Entry): void {
  try {
    mkdirSync(folder, { recursive: true });
    const file = logFile(folder);
    if (existsSync(file) && statSync(file).size > MAX) { const lines = readFileSync(file, "utf8").split("\n"); writeFileSync(file, lines.slice(Math.floor(lines.length / 2)).join("\n"), { mode: 0o600 }); }
    appendFileSync(file, `${JSON.stringify({ ...entry, ...(entry.why ? { why: entry.why.slice(0, 300) } : {}) })}\n`, { mode: 0o600 });
  } catch { /* A record that cannot be written does not stop a reading; the bridge says so in its own answer when it matters. */ }
}
/** The newest first. `chat` and `connection` narrow it. */
export function recent(folder: string, { chat, connection, limit = 30 }: Readonly<{ chat?: string; connection?: string; limit?: number }> = {}): Entry[] {
  let text: string;
  try { text = readFileSync(logFile(folder), "utf8"); } catch { return []; }
  const out: Entry[] = [], lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    if (!lines[i]) continue;
    try { const e = JSON.parse(lines[i]!) as Entry; if ((!chat || e.chat === chat) && (!connection || e.connection === connection)) out.push(e); } catch { /* a broken line */ }
  }
  return out;
}
