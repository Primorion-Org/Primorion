/** The routes of "Ligar um banco". The password comes in once, in `POST /api/bancos`, and no answer of any route here has it. */
import { CatalogError, record, text } from "../../catalog/registry.ts";
import type { Bancos } from "../../bancos/bancos.ts";

type Page = readonly [method: string, pattern: RegExp, handler: (args: string[], input: () => Promise<unknown>, gone: AbortSignal) => unknown];
const ID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
export function bancoRoutes(bancos: Bancos, paused: () => boolean, able: () => readonly Readonly<{ id: string; name: string }>[]): Readonly<{ pages: readonly Page[] }> {
  return { pages: [
    ["GET", /^\/api\/bancos$/, () => bancos.state()],
    ["POST", /^\/api\/bancos$/, async (_, input, gone) => { if (paused()) throw new CatalogError("conflict", "Os agentes estão parados. Continue os agentes antes de ligar um banco."); return bancos.connect(record(await input(), "Banco"), gone); }],
    ["POST", new RegExp(`^/api/bancos/${ID}/test$`), ([id]) => bancos.test(id!)],
    ["POST", new RegExp(`^/api/bancos/${ID}/repair$`), ([id]) => bancos.repair(id!)],
    ["POST", new RegExp(`^/api/bancos/${ID}/remove$`), ([id]) => bancos.remove(id!)],
    ["POST", new RegExp(`^/api/bancos/${ID}/mask$`), async ([id], input) => bancos.mask(id!, record(await input(), "Banco").on === true)],
    ["GET", new RegExp(`^/api/bancos/${ID}/log$`), ([id]) => ({ log: bancos.log({ connection: id!, limit: 100 }) })],
    ["GET", /^\/api\/bancos\/chat\/([\w-]{1,80})$/, ([chat]) => ({ ...bancos.forChat(chat!), able: able(), log: bancos.log({ chat: chat!, limit: 50 }) })],
    ["POST", /^\/api\/bancos\/chat\/([\w-]{1,80})$/, async ([chat], input) => { const v = record(await input(), "Banco"); return { ...bancos.choose(chat!, v.id === null ? null : text(v.id, "Banco", 64)), ...bancos.forChat(chat!), able: able() }; }],
  ] };
}
