/** A project from nothing, what a folder has before it is one, and the image, that never touches the folder of the person. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { deflateSync, crc32 } from "node:zlib";
import { startServer } from "./server.ts";
import { cleanPng } from "./routes/projects.ts";

const chunk = (kind: string, body: Buffer) => { const head = Buffer.alloc(8), foot = Buffer.alloc(4); head.writeUInt32BE(body.length); head.write(kind, 4, "latin1"); foot.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body]))); return Buffer.concat([head, body, foot]); };
const png = (side: number, ...more: Buffer[]) => { const h = Buffer.alloc(13); h.writeUInt32BE(side); h.writeUInt32BE(side, 4); h[8] = 8; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", h), ...more, chunk("IDAT", deflateSync(Buffer.alloc((side + 1) * side))), chunk("IEND", Buffer.alloc(0))]); };
const dir = mkdtempSync(path.join(tmpdir(), "primorion-projetos-")), repos = path.join(dir, "repos"); mkdirSync(repos);
const open = (name: string) => startServer({ port: 0, databasePath: path.join(dir, name, "a.sqlite") });
const asks = (server: Awaited<ReturnType<typeof open>>) => async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }); return { status: r.status, body: await r.json() as any }; };

test("a project from nothing: folder, README, AGENTS and Git, and nothing stays half made", async () => {
  const server = await open("um"), ask = asks(server);
  try {
    const made = await ask("projects/fresh", { name: "Barbearia do Zé", description: "Agenda para o celular.", folder: "barbearia", inside: repos, content: "front", allowAgents: true, git: true }), at = path.join(repos, "barbearia");
    assert.equal(made.status, 200); assert.equal(made.body.project.rootPath, at); assert.equal(made.body.project.mainKind, "front"); assert.equal(made.body.project.allowAgents, true); assert.equal(made.body.warning, "");
    assert.deepEqual(readdirSync(at).sort(), [".git", "AGENTS.md", "README.md"]); assert.equal(readFileSync(path.join(at, "README.md"), "utf8"), "# Barbearia do Zé\n\nAgenda para o celular.\n");
    const again = await ask("projects/fresh", { name: "Outra", folder: "barbearia", inside: repos }); assert.equal(again.status, 409); assert.match(again.body.error, /fica dentro do projeto “Barbearia do Zé”/);
    mkdirSync(path.join(repos, "cheia")); writeFileSync(path.join(repos, "cheia", "a.txt"), "x"); const full = await ask("projects/fresh", { name: "Cheia", folder: "cheia", inside: repos }); assert.equal(full.status, 409); assert.equal(full.body.taken, path.join(repos, "cheia")); assert.deepEqual(readdirSync(path.join(repos, "cheia")), ["a.txt"]);
    assert.equal((await ask("projects/fresh", { name: "Longe", folder: "longe", inside: path.join(repos, "não-existe") })).body.needsFolder, true); assert.equal((await ask("projects/fresh", { name: "Sobe", folder: "../sobe", inside: repos })).status, 400);
    // What fails when it is saved takes the folder away with it.
    assert.notEqual((await ask("projects/fresh", { name: "Sem fluxo", folder: "sem-fluxo", inside: repos, workflowId: "nenhum" })).status, 200); assert.equal(existsSync(path.join(repos, "sem-fluxo")), false);
  } finally { await server.close(); }
});
test("a folder is read before it becomes a project, and nothing in it changes", async () => {
  const at = path.join(repos, "padaria"), server = await open("dois"), ask = asks(server); mkdirSync(path.join(at, "public"), { recursive: true });
  writeFileSync(path.join(at, "README.md"), "# Padaria\n\n![selo](x.png)\n\nEncomendas de **bolos**, com [entrega](http://x).\n\nMais."); writeFileSync(path.join(at, "package.json"), '{"scripts":{"test":"node t"}}'); writeFileSync(path.join(at, "public", "logo.png"), png(16)); writeFileSync(path.join(at, "icon.png"), "não é imagem"); writeFileSync(path.join(at, "favicon.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>'); symlinkSync("/etc/hostname", path.join(at, "logo.svg"));
  for (const [place, name] of [["programa/icons", "app-icon_128.png"], ["node_modules/x", "logo.png"], ["fotos", "bolo.png"]] as const) { mkdirSync(path.join(at, place), { recursive: true }); writeFileSync(path.join(at, place, name), png(18)); }
  try {
    const { body } = await ask("folders/look", { path: at }); assert.equal(body.description, "Encomendas de bolos, com entrega."); assert.deepEqual(body.documents, ["README.md"]); assert.deepEqual(body.tests[0].commands, ["npm install", "npm test"]); assert.equal(body.empty, false);
    assert.deepEqual(body.images.map((i: any) => [i.path, i.data.slice(0, 15)]), [["favicon.svg", "data:image/svg+"], ["public/logo.png", "data:image/png;"], ["programa/icons/app-icon_128.png", "data:image/png;"]], "the nearest first, a deeper one too, and never what belongs to others"); assert.equal((await ask("folders/look", { path: path.join(at, "nada") })).status, 400);
  } finally { await server.close(); }
});
test("the image: a small PNG beside the data, only its version in the settings, and it goes in the backup", async () => {
  const server = await open("tres"), ask = asks(server), data = `data:image/png;base64,${png(64, chunk("tEXt", Buffer.from("segredo"))).toString("base64")}`;
  try {
    const { project } = (await ask("projects/fresh", { name: "Foto", folder: "foto", inside: repos })).body, before = readdirSync(project.rootPath); assert.deepEqual((await ask(`projects/${project.id}/image`)).body, { image: null });
    const { version } = (await ask(`projects/${project.id}/image`, { data })).body; assert.deepEqual(JSON.parse((await ask("state")).body.settings.projectImages), { [project.id]: version }); assert.deepEqual(readdirSync(project.rootPath), before);
    const kept = Buffer.from((await ask(`projects/${project.id}/image`)).body.image.split(",")[1], "base64"); assert.equal(kept.includes("segredo"), false); assert.deepEqual(kept, png(64));
    for (const wrong of ["", "data:image/svg+xml;base64,PHN2Zy8+", `data:image/png;base64,${png(300).toString("base64")}`]) assert.equal((await ask(`projects/${project.id}/image`, { data: wrong })).status, 400);
    assert.equal((await ask("projects/p-00000000/image")).status, 404);
    const backup = (await ask("backup")).body; assert.ok(backup.images[project.id]); await ask(`projects/${project.id}/image`, { remove: true }); assert.deepEqual([(await ask("state")).body.settings.projectImages, (await ask(`projects/${project.id}/image`)).body.image], ["{}", null]); await ask("backup", backup); assert.ok((await ask(`projects/${project.id}/image`)).body.image);
  } finally { await server.close(); }
});
test("only a whole PNG is taken", () => { assert.throws(() => cleanPng(png(16).subarray(0, 60))); assert.throws(() => cleanPng(Buffer.from("PNG"))); assert.deepEqual(cleanPng(png(16)), png(16)); });
