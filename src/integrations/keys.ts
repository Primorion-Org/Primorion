/** The keys of the AIs that answer in the conversation: the same safe of the MCPs, in a folder of its own. Each key is opened once and then stays only in memory, because Windows takes a while to open it. */
import { McpVault, SecretError, type Seal } from "./mcp/secrets.ts";

export class AiKeys {
  private readonly vault: McpVault;
  private readonly open = new Map<string, Promise<string>>();
  constructor(folder: string, seal: Seal) { this.vault = new McpVault(folder, seal); }
  has(id: string): boolean { return !!this.vault.about(id)?.keys.includes("chave"); }
  async keep(id: string, key: string): Promise<void> { await this.vault.keep(id, {}, { chave: key }); this.open.set(id, Promise.resolve(key)); }
  /** Two that ask together open it once. One that failed is tried again. */
  key(id: string): Promise<string> {
    const here = this.open.get(id); if (here) return here;
    const opening = this.vault.secrets(id).then(s => s.chave || (() => { throw new SecretError("Falta a chave. Preencha de novo."); })());
    this.open.set(id, opening); opening.catch(() => { if (this.open.get(id) === opening) this.open.delete(id); });
    return opening;
  }
  forget(id: string): void { this.open.delete(id); this.vault.forget(id); }
}
