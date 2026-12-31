import assert from "node:assert/strict";
import test from "node:test";
import { DrawingError, parseDrawing, readSvg } from "./drawing.ts";
import { parseTheme } from "./registry.ts";
import { THEMES } from "./themes.ts";
import { parseWear } from "./wear.ts";

const svg = (inside: string, more = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"${more}>${inside}</svg>`, DOT = '<circle cx="12" cy="12" r="5"/>';
const no = (text: string, why?: RegExp) => assert.throws(() => readSvg(text), (e: unknown) => e instanceof DrawingError && (!why || why.test(e.message)), text.slice(0, 120));

test("desenho próprio: formas comuns entram como dados limpos, com o traço que o arquivo pede", () => {
  const d = readSvg(`<?xml version="1.0" encoding="UTF-8"?>\n<!-- Feito à mão --><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" id="a" class="b" width="24px" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <g transform="translate(2,3) rotate(-10 5 5)"><path data-name="x>y" d="M3 21h18L12 3.5.5z" fill="#ABCDEF"></path><polygon points="1,2 3,4 5.5,-6"/></g>${DOT}<rect x="1" y="1" width="4" height="5" rx="1" fill="rgb(255, 0, 16)" opacity="50%"/></svg>`);
  assert.deepEqual(d.box, [0, 0, 24, 24]);
  assert.deepEqual(d.shapes[0]!.set, { fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round" });
  const [group, , rect] = d.shapes[0]!.kids!;
  assert.deepEqual([group!.set, group!.kids![0]!.set], [{ transform: "translate(2,3) rotate(-10 5 5)" }, { d: "M3 21h18L12 3.5.5z", fill: "#abcdef" }]);
  assert.deepEqual(rect!.set, { x: "1", y: "1", width: "4", height: "5", rx: "1", fill: "#ff0010", opacity: "0.5" });
  assert.deepEqual(parseDrawing(JSON.parse(JSON.stringify(d))), d);
  assert.doesNotMatch(JSON.stringify(d), /xmlns|data-name|class|Feito/);
});
test("desenho próprio: nada que age, aponta para fora ou se esconde passa", () => {
  no(svg("<script>alert(1)</script>"), /script/); no(svg("<SCRIPT>1</SCRIPT>")); no(svg(`<sCrIpT/>${DOT}`)); no(svg("<svg:script/>")); no(svg("<x:image/>"));
  no(svg("<style>*{fill:red}</style>"), /estilo/); no(svg('<image href="a.png"/>')); no(svg("<text>oi</text>"), /texto/); no(svg("oi"), /texto/); no(svg('<use href="#a"/>')); no(svg('<a href="x"><path d="M0 0"/></a>'));
  no(svg("<foreignObject><p/></foreignObject>")); no(svg('<animate attributeName="x"/>')); no(svg("<defs/>")); no(svg(`<svg viewBox="0 0 1 1">${DOT}</svg>`));
  for (const a of ['onclick="x()"', 'ONLOAD="x()"', 'x:onload="x()"', 'href="#a"', 'xlink:href="http://a"', 'XLINK:HREF="a"', 'style="fill:red"', 'fill="url(#a)"', 'fill="URL (http://a)"', 'filter="url(#f)"', 'mask="url( #m )"', 'data-x="javascript:alert(1)"', 'id="JaVaScRiPt :a"', 'class="&#106;avascript"', 'fill="&quot;"', 'fill="red;x"', 'fill="var(--x)"', 'stroke-width="1em"', 'opacity="calc(1)"', 'transform="translate(1)url(x)"', 'transform="perspective(1)"']) no(svg(`<circle cx="1" cy="1" r="1" ${a}/>`));
  no(svg(DOT, ' onload="x()"')); no(svg(DOT, ' style="background:url(x)"'));
  no(`<!DOCTYPE svg [<!ENTITY a "b">]>${svg(DOT)}`); no(`<!doctype svg>${svg(DOT)}`); no(svg(`<![CDATA[<script>1</script>]]>${DOT}`)); no(`${svg(DOT)}<script>1</script>`); no(`<?xml-stylesheet href="a"?>${svg(DOT)}`); no(svg(`<?php 1 ?>${DOT}`));
  no(svg("<!-- <!-- --> --><script/>")); no(svg('<circle r="1"><script/></circle>')); no(svg("<circle r=1/>")); no(svg('<circle r="1" r="2"/>')); no(svg('<circle r="1"')); no("<html></html>"); no(""); no("<svg/>"); no(svg("")); no(svg("<g></g>"));
});
test("desenho próprio: tamanho, quantidade, profundidade e números têm limite", () => {
  no(svg(DOT.repeat(201)), /formas demais/); assert.equal(readSvg(svg(DOT.repeat(200))).shapes.length, 200);
  no(svg(`${"<g>".repeat(20)}${DOT}${"</g>".repeat(20)}`), /grupos demais/); no(svg(`<!--${"a".repeat(60_001)}-->${DOT}`), /grande demais/); no(svg(`<path d="M0 0${"L1 1".repeat(6000)}"/>`));
  no(svg('<circle r="1e99"/>')); no(svg('<circle r="-1"/>')); no(svg('<circle r="NaN"/>')); no(svg('<circle r="Infinity"/>')); no(svg('<circle r="999999999999"/>')); no(svg('<path d="M0 0L1e9 1"/>')); no(svg('<path d="L0 0"/>')); no(svg('<path d="M0 0 url(x)"/>')); no(svg('<polygon points="1,2;3"/>'));
  no('<svg viewBox="0 0 0 24"><circle r="1"/></svg>'); no('<svg viewBox="0 0 900 2"><circle r="1"/></svg>'); no('<svg width="100%" height="100%"><circle r="1"/></svg>');
});
test("desenho próprio: em um arquivo de tema, a estrutura passa pelas mesmas regras", () => {
  const good = readSvg(svg(DOT)), of = (shape: object) => parseDrawing({ box: [0, 0, 24, 24], shapes: [shape] });
  assert.deepEqual(parseDrawing({ ...good, script: "x", shapes: [{ ...good.shapes[0], extra: 1 }] }), good);
  for (const bad of [{ tag: "script", set: {} }, { tag: "constructor", set: {} }, { tag: "path", set: { d: "M0 0", onClick: "x" } }, { tag: "path", set: { d: "M0 0", dangerouslySetInnerHTML: "x" } }, { tag: "path", set: { d: "M0 0", style: "x" } }, { tag: "path", set: { d: "M0 0", __proto__: null, fill: "url(#a)" } }, { tag: "path", set: { d: 5 } }, { tag: "path", set: [] }, { tag: "path", set: {} }, { tag: "circle", set: { r: "1", href: "x" } }, null, "x"]) assert.equal(of(bad as object), null, JSON.stringify(bad));
  assert.equal(parseDrawing({ box: [0, 0, "24", 24], shapes: good.shapes }), null); assert.equal(parseDrawing(null), null);
  const wear = { logo: { piece: "proprio", drawing: good }, crowd: { piece: "proprio", drawing: { box: [0, 0, 1, 1], shapes: [{ tag: "script", set: {} }] } }, side: { piece: "proprio", drawing: good } };
  assert.deepEqual(parseWear(wear), { logo: { piece: "proprio", still: false, colour: "", much: 2, pace: 2, drawing: good } });
  assert.deepEqual(parseTheme({ ...THEMES.cafe, wear }).wear!.logo!.drawing, good);
  assert.equal(parseWear({ logo: { piece: "coroa", drawing: good } }).logo!.drawing, undefined);
});

test("desenho próprio: muitos espaços entre os comandos não prendem o programa", () => {
  const long = "scale(1)  ".repeat(40), start = performance.now();
  no(svg(`<circle cx="1" cy="1" r="1" transform="${long}x"/>`));
  assert.equal(readSvg(svg(`<circle cx="1" cy="1" r="1" transform="${long}"/>`)).shapes[0]!.set.transform, "scale(1) ".repeat(40).trim());
  for (const bad of ["scale()", "scale(1", "scale(1 2 3 4 5 6 7)", "scale(1;2)", "scale(a)"]) no(svg(`<circle cx="1" cy="1" r="1" transform="${bad}"/>`));
  assert.ok(performance.now() - start < 1000);
});
