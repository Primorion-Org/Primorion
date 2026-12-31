import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { discoverMcps } from "../integrations/mcp/discover.ts";
import { ClientError, commandFor, connect, disconnect, entryText, fileOf, fromLinux, launch, launchFromLinux, opencodeText, preview, vscodeText } from "./clients.ts";

const SECRET = "pmcp_0123456789_abcdefghijklmnopqrstuvwxyz012345";
const at = () => { const home = mkdtempSync(path.join(tmpdir(), "primorion-clientes-")); return { home, where: { home, appData: path.join(home, "AppData"), codexHome: path.join(home, ".codex"), node: "C:\\Users\\Ana Maria\\AppData\\Local\\Primorion\\recursos\\node.exe", script: "C:\\Users\\Ana Maria\\AppData\\Local\\Primorion\\recursos\\harness\\src\\mcp-proprio\\stdio.ts", windows: false } }; };
const l = (where: object) => launch(SECRET, "C:\\Users\\Ana Maria\\AppData\\Local\\AgentHarness\\dados", where);

test("Claude (aplicativo): the entry goes in, everything else stays, a copy is kept, and it comes out again", () => {
  const { home, where } = at(), file = fileOf("claude-app", where);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const before = `{\n    "globalShortcut": "Ctrl+Space",\n    "mcpServers": {\n        "outro": { "command": "npx", "args": ["-y", "x"], "env": { "K": "v" } }\n    },\n    "preferences": { "a": [1, 2, { "b": null }] }\n}\n`;
    writeFileSync(file, before);
    const seen = preview("claude-app", l(where), where);
    assert.deepEqual([seen.file, seen.exists, seen.taken], [file, true, false]);
    assert.ok(!seen.text.includes("abcdefghij") && seen.text.includes("pmcp_0123456789_••••"), "the key is not shown before");
    assert.equal(readFileSync(file, "utf8"), before, "looking changes nothing");
    const wrote = connect("claude-app", l(where), 5, where), now = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(readFileSync(wrote.copy!, "utf8"), before, "the copy is the file as it was");
    assert.deepEqual(now.mcpServers.primorion, { command: where.node, args: ["--disable-warning=ExperimentalWarning", where.script], env: { PRIMORION_CHAVE: SECRET, PRIMORION_DADOS: "C:\\Users\\Ana Maria\\AppData\\Local\\AgentHarness\\dados" } });
    assert.deepEqual({ ...now, mcpServers: { outro: now.mcpServers.outro } }, JSON.parse(before), "nothing else changed");
    assert.deepEqual(Object.keys(now), ["globalShortcut", "mcpServers", "preferences"], "in the same order");
    assert.match(readFileSync(file, "utf8"), /\n    "globalShortcut"/, "with the spacing it had");
    // What the Primorion itself finds in this computer does not show the key.
    assert.ok(!JSON.stringify(discoverMcps([], home, where.appData)).includes("abcdefghij"));
    // Connecting again replaces its own entry, with another copy.
    const again = connect("claude-app", launch("pmcp_aaaaaaaaaa_abcdefghijklmnopqrstuvwxyz012345", "D", where), 6, where);
    assert.notEqual(again.copy, wrote.copy);
    assert.equal(disconnect("claude-app", wrote, "0123456789"), false, "the entry of another key is not taken away");
    // The person changed the file meanwhile: that stays.
    const mid = JSON.parse(readFileSync(file, "utf8")); mid.novo = true; writeFileSync(file, JSON.stringify(mid, null, 4));
    assert.equal(disconnect("claude-app", again, "aaaaaaaaaa"), true);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { ...JSON.parse(before), novo: true });
    assert.equal(disconnect("claude-app", again, "aaaaaaaaaa"), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("a file that does not exist is made, and one that the Primorion cannot read safely is left alone", () => {
  const { home, where } = at(), file = fileOf("claude-code", where);
  try {
    assert.equal(preview("claude-code", l(where), where).exists, false);
    const wrote = connect("claude-code", l(where), 1, where);
    assert.equal(wrote.copy, null);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8")).mcpServers), ["primorion"]);
    assert.equal(disconnect("claude-code", wrote, "0123456789"), true);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { mcpServers: {} });
    for (const odd of ['{ // comentário\n "mcpServers": {} }', "[1]", '{"mcpServers": []}', '{"mcpServers":{"primorion":{"command":"outro"}}}']) {
      writeFileSync(file, odd);
      if (odd.includes("outro")) assert.equal(preview("claude-code", l(where), where).taken, true);
      assert.throws(() => connect("claude-code", l(where), 1, where), ClientError);
      assert.equal(readFileSync(file, "utf8"), odd, "nothing was changed");
      assert.ok(!existsSync(`${file}.antes-do-primorion-9`));
    }
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("Codex: a block of its own at the end of config.toml, which leaves without touching the rest", () => {
  const { home, where } = at(), file = fileOf("codex", where);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const before = `model = "gpt-5"\n# meu comentário\n\n[mcp_servers.context7]\ncommand = "npx"\nargs = ["-y", "@upstash/context7-mcp"]\n\n[mcp_servers.context7.env]\nA = "b"`;
    writeFileSync(file, before);
    const wrote = connect("codex", l(where), 1, where), now = readFileSync(file, "utf8");
    assert.ok(now.startsWith(`${before}\n\n# >>> Primorion`), now);
    assert.match(now, /\[mcp_servers\.primorion\]\ncommand = "C:\\\\Users\\\\Ana Maria\\\\AppData\\\\Local\\\\Primorion\\\\recursos\\\\node\.exe"\nargs = \["--disable-warning=ExperimentalWarning", "C:\\\\Users.*stdio\.ts"\]\n\n\[mcp_servers\.primorion\.env\]\nPRIMORION_CHAVE = "pmcp_0123456789_/);
    // The Primorion reads it back as Codex would: the same program and both variables.
    const found = discoverMcps([], home, where.appData).find(m => m.name === "primorion")!;
    assert.deepEqual([found.source, found.variables], ["Codex", ["PRIMORION_CHAVE", "PRIMORION_DADOS"]]);
    connect("codex", l(where), 2, where);
    assert.equal(readFileSync(file, "utf8").split("[mcp_servers.primorion]").length, 2, "connecting again does not repeat the block");
    assert.equal(disconnect("codex", wrote, "0123456789"), true);
    assert.equal(readFileSync(file, "utf8"), `${before}\n`);
    writeFileSync(file, `${before}\n\n[mcp_servers.primorion]\ncommand = "outro"\n`);
    assert.equal(preview("codex", l(where), where).taken, true);
    assert.throws(() => connect("codex", l(where), 3, where), /não foi feita por aqui/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("the texts to copy, and the way from the Linux inside Windows", () => {
  const { home, where } = at();
  try {
    const mine = l(where), linux = launchFromLinux(mine);
    assert.equal(fromLinux("C:\\Users\\Ana Maria\\x.exe"), "/mnt/c/Users/Ana Maria/x.exe");
    assert.equal(linux.command, "/mnt/c/Users/Ana Maria/AppData/Local/Primorion/recursos/node.exe");
    assert.deepEqual(linux.env, {}, "variables of Linux do not reach a program of Windows");
    assert.deepEqual(linux.args.slice(2), ["--dados=C:\\Users\\Ana Maria\\AppData\\Local\\AgentHarness\\dados", `--chave=${SECRET}`]);
    assert.equal(linux.args[1], where.script, "the Node.js of Windows receives the path of Windows");
    assert.deepEqual(JSON.parse(entryText("outra", mine)).mcpServers.primorion.env.PRIMORION_CHAVE, SECRET);
    // VS Code and opencode do not read the format of the others.
    assert.deepEqual(JSON.parse(vscodeText(mine)), { servers: { primorion: { type: "stdio", command: mine.command, args: [...mine.args], env: { ...mine.env } } } });
    assert.deepEqual(JSON.parse(opencodeText(mine)), { mcp: { servers: { primorion: { type: "local", command: [mine.command, ...mine.args], environment: { ...mine.env } } } } });
    assert.deepEqual(JSON.parse(opencodeText(linux)), { mcp: { servers: { primorion: { type: "local", command: [linux.command, ...linux.args] } } } });
    assert.match(commandFor("claude-code", mine), /^claude mcp add-json --scope user primorion '\{"command":"C:/);
    assert.match(commandFor("codex", linux), /^codex mcp add primorion -- '\/mnt\/c\/Users\/Ana Maria\/.*node\.exe' '--disable-warning=ExperimentalWarning' /);
    assert.match(commandFor("codex", mine), /^codex mcp add primorion --env 'PRIMORION_CHAVE=pmcp_.*' --env 'PRIMORION_DADOS=.*' -- /);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

/** What `toml_edit` 0.22, the library that Codex writes with, really gave back after a folder was trusted: before the last comment. */
const afterCodex = (text: string) => text.replace("# <<< Primorion", `\n[projects.'C:\\Repos\\app']\ntrust_level = "trusted"\n\n# da pessoa\n[mcp_servers.outro]\ncommand = "npx"\n# <<< Primorion`);
test("Codex: what Codex itself adds inside our marks stays, on connecting again and on leaving", () => {
  const { home, where } = at(), file = fileOf("codex", where);
  try {
    mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, 'model = "gpt-5"\n');
    connect("codex", l(where), 1, where);
    writeFileSync(file, afterCodex(readFileSync(file, "utf8")));
    const wrote = connect("codex", launch("pmcp_aaaaaaaaaa_abcdefghijklmnopqrstuvwxyz012345", "D", where), 2, where), again = readFileSync(file, "utf8");
    for (const kept of ["trust_level", "# da pessoa", "[mcp_servers.outro]"]) assert.equal(again.split(kept).length, 2, kept);
    assert.equal(again.split("[mcp_servers.primorion]").length, 2);
    assert.ok(!again.includes(SECRET), "the key of before leaves");
    writeFileSync(file, afterCodex(readFileSync(file, "utf8")).replace("[mcp_servers.outro]", "[mcp_servers.outro2]"));
    assert.equal(disconnect("codex", wrote, "aaaaaaaaaa"), true);
    const left = readFileSync(file, "utf8");
    assert.ok(!/primorion/i.test(left), left);
    for (const kept of ['model = "gpt-5"', "trust_level", "[mcp_servers.outro]", "[mcp_servers.outro2]"]) assert.ok(left.includes(kept), kept);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("other ways of writing our name in Codex, a link, and letters of another format", () => {
  const { home, where } = at(), file = fileOf("codex", where), claude = fileOf("claude-code", where);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    for (const odd of ['[mcp_servers]\nprimorion = { command = "x" }\n', '[ mcp_servers . "primorion" ]\ncommand = "x"\n', 'mcp_servers = { a = { command = "x" } }\n', 'mcp_servers.primorion.command = "x"\n']) {
      writeFileSync(file, odd);
      assert.equal(preview("codex", l(where), where).taken, true, odd);
      assert.throws(() => connect("codex", l(where), 1, where), ClientError);
      assert.equal(readFileSync(file, "utf8"), odd);
    }
    const old = Buffer.from('# configura\xe7\xe3o\nmodel = "x"\n', "latin1"); writeFileSync(file, old);
    assert.throws(() => connect("codex", l(where), 1, where), /formato de letras/);
    assert.deepEqual(readFileSync(file), old, "nothing was changed");
    if (process.platform === "win32") return;
    // Who keeps the settings in a folder of their own has a link here.
    const own = path.join(home, "meus-ajustes.json"); writeFileSync(own, '{"a":1}'); symlinkSync(own, claude);
    connect("claude-code", l(where), 1, where);
    assert.ok(lstatSync(claude).isSymbolicLink());
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(own, "utf8"))), ["a", "mcpServers"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
