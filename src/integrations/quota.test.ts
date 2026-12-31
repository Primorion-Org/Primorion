import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { nextDay, Quota } from "./quota.ts";

const start = Date.UTC(2026, 11, 28, 15), rules = { limits: { minute: 3, day: 10, minuteTokens: 1000, dayTokens: 5000 }, zone: "UTC", renews: "à meia-noite" };
const world = (file: string | null = null) => { const time = { now: start }; return { time, q: new Quota(file, () => time.now) }; };

test("it counts, says whose number it is, warns at 80% and starts again the next day", () => {
  const { q, time } = world(); for (let i = 0; i < 7; i++) q.used("a", rules, 100); assert.equal(q.view("a", rules).level, "ok");
  q.used("a", rules, null, 100); const v = q.view("a", rules); assert.equal(v.level, "perto"); assert.deepEqual(v.lines[0], { what: "pedidos", used: 8, limit: 10, source: "conta", limitFrom: "pagina" }); assert.equal(v.unknown, 1); assert.equal(v.renewsAt, Date.UTC(2026, 11, 29));
  time.now += 86_400_000; assert.equal(q.view("a", rules).lines[0]!.used, 0);
});
test("our own count never stops a message, and the number of the service does", () => {
  const { q, time } = world(); for (let i = 0; i < 12; i++) { q.used("a", rules, 10); time.now += 61_000; } assert.equal(q.view("a", rules).level, "acabou"); assert.equal(q.may("a", rules, 100).go, true);
  q.told("a", rules, { day: { limit: 10, left: 1, renewsAt: time.now + 3_600_000 } }); assert.equal(q.may("a", rules, 100).go, true); q.used("a", rules, 10); const no: any = q.may("a", rules, 100); assert.equal(no.why, "dia"); assert.match(no.text, /Renova/);
  time.now += 3_600_001; assert.equal(q.may("a", rules, 100).go, true);
});
test("the minute waits for the oldest request to leave, and by tokens only when the service told", () => {
  const { q, time } = world(); q.used("a", rules, 100); time.now += 10_000; q.used("a", rules, 100); q.used("a", rules, 100); assert.deepEqual(q.may("a", rules, 10), { go: false, why: "minuto", until: start + 60_000 });
  time.now = start + 60_001; assert.equal(q.may("a", rules, 10).go, true); time.now += 61_000; q.used("a", rules, 700); assert.equal(q.may("a", rules, 400).go, true); q.told("a", rules, { minuteTokens: { limit: 1000, left: 300, renewsAt: time.now + 9000 } }); assert.deepEqual(q.may("a", rules, 400), { go: false, why: "minuto", until: time.now + 9000 }); assert.equal((q.may("a", rules, 1001) as any).why, "tamanho");
});
test("less tokens than a message has been taking is said before", () => { const { q, time } = world(); for (let i = 0; i < 3; i++) { q.used("a", rules, 1500); time.now += 61_000; } const v = q.view("a", rules); assert.equal(v.level, "perto"); assert.match(v.tight, /Restam cerca de 500 tokens hoje, e cada mensagem tem usado 1\.500/); });
test("it survives closing, and a broken file only counts again", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "cota-")), "c.json"), { q } = world(file); q.used("a", rules, 50); assert.equal(world(file).q.view("a", rules).lines[0]!.used, 1); writeFileSync(file, "{"); assert.equal(world(file).q.view("a", rules).lines[0]!.used, 0);
});
test("the next day of another place, in the days of the change of the clock too", () => {
  assert.equal(nextDay(Date.UTC(2026, 11, 28, 15), "America/Los_Angeles"), Date.UTC(2026, 11, 29, 8)); assert.equal(nextDay(Date.UTC(2026, 2, 8, 12), "America/Los_Angeles"), Date.UTC(2026, 2, 9, 7)); assert.equal(nextDay(Date.UTC(2026, 10, 1, 12), "America/Los_Angeles"), Date.UTC(2026, 10, 2, 8));
});
