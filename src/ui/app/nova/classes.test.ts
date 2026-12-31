/** Two screens with the same class name already broke each other twice. A new class has the prefix of its screen, and lives in one file.
 * What existed before is in classes.json, and that list only gets smaller. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { classesOf, cssFiles, rulesOf } from "./classes.ts";

/** When something leaves the list, lower these. Never raise them. */
const MOST = { loose: 746, twice: 147 };
const here = import.meta.dirname, known = JSON.parse(readFileSync(path.join(here, "classes.json"), "utf8")) as { semPrefixo: string[]; emDoisArquivos: Record<string, string[]> };
const now = classesOf(cssFiles(path.join(here, "..")));

test("a new class of CSS has the prefix of its screen", () => {
  assert.deepEqual(now.loose.filter(c => !known.semPrefixo.includes(c)), [], "Classe nova sem prefixo. Comece o nome com o prefixo da sua tela, como mold- ou inicio- (a lista está em nova/classes.ts).");
  assert.deepEqual(known.semPrefixo.filter(c => !now.loose.includes(c)), [], "Estas classes não existem mais: tire de semPrefixo, em nova/classes.json, e baixe o número do teste.");
  assert.ok(known.semPrefixo.length <= MOST.loose, `A lista só diminui: ${known.semPrefixo.length}, e o máximo é ${MOST.loose}.`);
});
test("the same class is not dressed in two files", () => {
  // The CodeMirror names its own pieces, the same in each editor. They are only dressed inside a class of one screen.
  for (const [file, css] of cssFiles(path.join(here, ".."))) for (const r of rulesOf(css)) if (r.dressed.some(c => c.startsWith("cm-"))) assert.ok(r.all.some(c => /^(cod|doced|docv)-/.test(c)), `${file}: .${r.dressed.join(" .")} fora da classe da sua tela`);
  const more = Object.entries(now.twice).filter(([c, at]) => !c.startsWith("cm-") && at.some(f => !known.emDoisArquivos[c]?.includes(f))).map(([c, at]) => `.${c}: ${at.join(", ")}`);
  assert.deepEqual(more, [], "A mesma classe em dois arquivos. Use outro nome, ou escreva a regra dentro de uma classe com o seu prefixo.");
  const gone = Object.entries(known.emDoisArquivos).filter(([c, at]) => at.some(f => !now.twice[c]?.includes(f))).map(([c]) => c);
  assert.deepEqual(gone, [], "Estas já não se repetem como antes: corrija emDoisArquivos, em nova/classes.json, e baixe o número do teste.");
  assert.ok(Object.keys(known.emDoisArquivos).length <= MOST.twice, `A lista só diminui: ${Object.keys(known.emDoisArquivos).length}, e o máximo é ${MOST.twice}.`);
});
test("the reader sees what a rule dresses, and not what it only asks", () => {
  assert.deepEqual(rulesOf(`/* .no */ @media (max-width: 9px) { .a:has(.b) > .c:not(.d), .e::before { x: url(".f") } } @keyframes g { 50% { x: 1 } } .h :is(.i, .j) {}`), [
    { all: ["a", "b", "c", "d"], dressed: ["c"] }, { all: ["e"], dressed: ["e"] }, { all: ["h", "i", "j"], dressed: ["i", "j"] }]);
  const files = new Map([["um.css", ".x {} .mold-a .y {} .mold-b {}"], ["dois.css", ".x {} .y {} .mold-b {}"]]);
  assert.deepEqual(classesOf(files), { loose: ["x", "y"], twice: { "mold-b": ["dois.css", "um.css"], x: ["dois.css", "um.css"] } });
});
