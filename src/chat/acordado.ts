/**
 * Keeps the Linux of Windows (WSL) open while the person is in a conversation with an AI that lives there.
 * Windows closes that Linux about a minute after its last program ends, and opening it again can take minutes on a
 * slow computer: each message would pay for that. Here one small program (`sleep`) stays in it for a few minutes.
 * It goes through the same supervisor of everything else: it has a time to end, and ends with the Primorion.
 * It reads nothing and receives nothing. Outside Windows, or without an AI in Linux, this does nothing.
 */
import { tmpdir } from "node:os";
import { reducedEnvironment, supervise } from "../execution/supervisor/supervisor.ts";
import { wslProgram, wslTarget } from "../execution/codex/wsl.ts";

export class Awake {
  private readonly programs: () => Readonly<Record<string, string | null>>;
  private readonly paused: () => boolean;
  private readonly minutes: number;
  private readonly windows: boolean;
  private now: { abort: AbortController; until: number; done: Promise<unknown> } | null = null;
  private wanted = 0;
  private last: string | null = null;
  private closed = false;
  /** How long the first line took to come the last time that it was opened, for who wants to know. */
  opened: number | null = null;
  constructor(programs: () => Readonly<Record<string, string | null>>, paused: () => boolean = () => false, minutes = 8, windows = process.platform === "win32") { this.programs = programs; this.paused = paused; this.minutes = minutes; this.windows = windows; }

  /** The Linux where this AI is, or null when it is a program of Windows, or not a program at all. */
  private distro(ai: string): string | null {
    if (!this.windows) return null;
    const file = this.programs()[ai === "claude-code" ? "claude" : ai];
    return (file ? wslTarget(file) : null)?.distro ?? null;
  }
  /** The person just wrote to this AI: its Linux stays open for some minutes from now. Cheap, and never throws. */
  touch(ai: string | null): void {
    try {
      if (this.closed || this.paused() || !ai) return;
      const distro = this.distro(ai); if (!distro) return;
      this.last = ai;
      this.wanted = Date.now() + this.minutes * 60_000;
      if (!this.now) this.start(distro);
    } catch { /* it is only slower */ }
  }
  private start(distro: string): void {
    const abort = new AbortController(), seconds = this.minutes * 60, began = Date.now();
    const done = supervise({ file: wslProgram.file, args: ["-d", distro, "--exec", "/bin/sleep", String(seconds)], cwd: tmpdir(), env: { ...reducedEnvironment(), WSL_UTF8: "1" }, timeoutMs: (seconds + 30) * 1000, signal: abort.signal, maxBytes: 4096 })
      .then(result => { if (result.status === "exited" && result.exitCode === 0) this.opened = Math.max(0, result.elapsedMs - seconds * 1000); return result.status === "exited" && result.exitCode === 0; }, () => false)
      .then(ok => {
        this.now = null;
        // Somebody wrote in the meantime: one more turn. A Linux that does not open is not insisted on.
        if (ok && !this.closed && !this.paused() && this.wanted > Date.now() + 30_000 && Date.now() - began > 30_000) this.touch(this.last);
      });
    this.now = { abort, until: began + seconds * 1000, done };
  }
  running(): boolean { return this.now !== null; }
  /** “Parar os agentes” and the end of the Primorion: nothing of it stays. */
  async stop(forever = false): Promise<void> { if (forever) this.closed = true; this.wanted = 0; const now = this.now; now?.abort.abort(); await now?.done; }
}
