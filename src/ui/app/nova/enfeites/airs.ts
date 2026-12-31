/** What moves in the air of each theme: how each thing is made and how it is drawn. No page here, so that it runs out of the line that answers to the person. */
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** `room` is the space of each item. */
export type AirKind = Readonly<{ room: number; make: (width: number, height: number) => unknown; paint: (pen: Pen, item: never, passed: number, width: number, height: number, colours: readonly string[]) => void }>;
const air = <T>(room: number, make: (width: number, height: number) => T, paint: (pen: Pen, item: T, passed: number, width: number, height: number, colours: readonly string[]) => void): AirKind => ({ room, make, paint });
type Dot = { x: number; y: number; r: number; v: number; turn: number; sway: number; kind: number };
const some = (width: number, height: number): Dot => ({ x: Math.random() * width, y: Math.random() * height, r: Math.random(), v: Math.random(), turn: Math.random() * 6.3, sway: 5 + Math.random() * 14, kind: Math.floor(Math.random() * 3) });
/** What goes past one edge comes back by the other. */
const wrap = (d: Dot, width: number, height: number, edge = 14) => { if (d.y > height + edge) { d.y = -edge; d.x = Math.random() * width; } if (d.y < -edge) { d.y = height + edge; d.x = Math.random() * width; } if (d.x > width + edge) d.x = -edge; if (d.x < -edge) d.x = width + edge; };

/** A leaf and a petal fall alike: they turn, and show less when they are on their side. */
const falling = (room: number, shape: (pen: Pen, size: number) => void, vein: boolean, both = false) => air(room, some, (pen, s, t, w, h, [first, , second]) => {
  const colour = both && s.kind ? second : first; s.y += (13 + s.v * 17) * t; s.x += (4 + Math.sin(s.turn) * 12) * t; s.turn += t * (.5 + s.r * .7); wrap(s, w, h); const size = 4 + s.r * 4.5;
  pen.save(); pen.translate(s.x + Math.sin(s.turn) * s.sway, s.y); pen.rotate(s.turn * .8 + s.kind); pen.scale(1, .4 + Math.abs(Math.cos(s.turn * .9)) * .6); pen.fillStyle = colour!; pen.globalAlpha = .34 + s.r * .3;
  pen.beginPath(); shape(pen, size); pen.fill(); if (vein) { pen.strokeStyle = colour!; pen.lineWidth = .9; pen.globalAlpha = .75; pen.beginPath(); pen.moveTo(-size * 1.35, 0); pen.lineTo(size * .7, 0); pen.stroke(); } pen.restore();
});

/** Few flakes and slow. */
const snow = air(15_000, (width, height) => ({ x: Math.random() * width, y: Math.random() * height, r: 1 + Math.random() * 2.4, v: 14 + Math.random() * 26, sway: 6 + Math.random() * 14, turn: Math.random() * 6.3 }), (pen, f, passed, width, height, [colour]) => {
    f.y += f.v * passed; f.turn += passed * .8;
    if (f.y > height + 5) { f.y = -5; f.x = Math.random() * width; }
    pen.fillStyle = colour!; pen.globalAlpha = .35 + f.r / 6; pen.beginPath(); pen.arc(f.x + Math.sin(f.turn) * f.sway, f.y, f.r, 0, 6.3); pen.fill();
  });
/** Few and slow, behind the cards. One in four is a piece of paper, the others are points of light. */
const sparks = air(19_000, (width, height) => ({ x: Math.random() * width, y: Math.random() * height, r: 1 + Math.random() * 1.9, v: 10 + Math.random() * 20, sway: 5 + Math.random() * 12, turn: Math.random() * 6.3, paper: Math.random() < .25, colour: Math.floor(Math.random() * 3) }), (pen, s, passed, width, height, colours) => {
    s.y -= s.v * passed; s.turn += passed * .7;
    if (s.y < -6) { s.y = height + 6; s.x = Math.random() * width; }
    pen.fillStyle = colours[s.paper ? s.colour : 0] || "#c9992e"; pen.globalAlpha = s.paper ? .6 : .4 + s.r / 7;
    const x = s.x + Math.sin(s.turn) * s.sway;
    pen.beginPath();
    if (s.paper) { pen.save(); pen.translate(x, s.y); pen.rotate(s.turn); pen.scale(1, .35 + Math.abs(Math.cos(s.turn * 1.4)) * .65); pen.rect(-2.6, -1.7, 5.2, 3.4); pen.restore(); } else pen.arc(x, s.y, s.r, 0, 6.3);
    pen.fill();
  });
const stars = air(11_000, some, (pen, s, t, w, h, [colour]) => {
  s.turn += t * (1 + s.v * 1.8); s.x += t * 3; wrap(s, w, h); const size = .9 + s.r * 1.9, glow = .16 + (Math.sin(s.turn) + 1) * .42;
  pen.fillStyle = colour!; pen.globalAlpha = glow; pen.beginPath();
  if (s.kind === 0 && s.r > .5) { const far = size * 2.6; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? size * .7 : far; pen.lineTo(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d); } } else pen.arc(s.x, s.y, size, 0, 6.3);
  pen.fill();
});
const fireflies = air(26_000, some, (pen, s, t, w, h, [colour]) => {
  s.turn += t * (.35 + s.v * .5); s.x += Math.cos(s.turn) * 14 * t; s.y += Math.sin(s.turn * 1.3) * 12 * t; wrap(s, w, h);
  const on = Math.max(0, Math.sin(s.turn * 2.1 + s.kind)), r = 1.6 + s.r * 1.3; pen.fillStyle = colour!;
  pen.globalAlpha = .1 + on * .18; pen.beginPath(); pen.arc(s.x, s.y, r * 4, 0, 6.3); pen.fill(); pen.globalAlpha = .3 + on * .65; pen.beginPath(); pen.arc(s.x, s.y, r, 0, 6.3); pen.fill();
});
const bubbles = air(24_000, some, (pen, s, t, w, h, [colour]) => {
  s.y -= (10 + s.v * 20) * t; s.turn += t; wrap(s, w, h); const r = 2 + s.r * s.r * 9, x = s.x + Math.sin(s.turn) * s.sway * .5;
  pen.strokeStyle = colour!; pen.fillStyle = colour!; pen.lineWidth = 1.1; pen.globalAlpha = .5; pen.beginPath(); pen.arc(x, s.y, r, 0, 6.3); pen.stroke(); pen.globalAlpha = .09; pen.fill();
  pen.globalAlpha = .6; pen.beginPath(); pen.arc(x, s.y, r * .62, 3.5, 4.5); pen.stroke();
});
const leaves = falling(30_000, (pen, s) => { pen.moveTo(-s, 0); pen.quadraticCurveTo(0, -s * .95, s, 0); pen.quadraticCurveTo(0, s * .95, -s, 0); }, true);
const petals = falling(26_000, (pen, s) => { pen.moveTo(-s * .8, 0); pen.bezierCurveTo(-s * .4, -s, s * .9, -s * .8, s * .55, 0); pen.bezierCurveTo(s * .9, s * .8, -s * .4, s, -s * .8, 0); }, false);
const rain = air(15_000, some, (pen, s, t, w, h, [colour]) => {
  s.y += (130 + s.v * 130) * t; s.x -= 16 * t; wrap(s, w, h, 18); const long = 7 + s.v * 9; pen.strokeStyle = colour!; pen.lineCap = "round"; pen.lineWidth = .9 + s.r * .6; pen.globalAlpha = .2 + s.r * .3; pen.beginPath(); pen.moveTo(s.x, s.y); pen.lineTo(s.x - long * .11, s.y + long); pen.stroke();
});
/** Small lights that go up slowly and open and close. */
const dust = air(14_000, some, (pen, s, t, w, h, [colour]) => {
  s.y -= (5 + s.v * 13) * t; s.turn += t * (1.2 + s.v * 1.6); wrap(s, w, h); const open = Math.max(0, Math.sin(s.turn)), size = (1.6 + s.r * 4.2) * (.35 + open * .65), x = s.x + Math.sin(s.turn * .5) * s.sway;
  pen.fillStyle = colour!; pen.globalAlpha = .18 + open * .65; pen.beginPath(); if (s.kind) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? size * .32 : size * 1.5; pen.lineTo(x + Math.cos(a) * d, s.y + Math.sin(a) * d); } else pen.arc(x, s.y, size * .5, 0, 6.3); pen.fill();
});
const SIGNS = "01{}<>/;=$#*+[]%&01", CELL = 16;
/** Columns of signs, like an old terminal. Each sign stays in its place, and it is the light that goes down. */
const code = air(30_000, some, (pen, s, t, w, h, [colour]) => {
  const long = 7 + Math.floor(s.r * 9), col = Math.round(s.x / CELL), head = Math.floor((s.y += (38 + s.v * 60) * t) / CELL); wrap(s, w, h, CELL * 16); s.turn += t;
  pen.fillStyle = colour!; pen.font = "600 13px Consolas, 'Cascadia Mono', monospace"; pen.textAlign = "center";
  for (let i = 0; i < long; i++) { const row = head - i; if (row < 0 || row * CELL > h + CELL) continue; pen.globalAlpha = i ? .42 * (1 - i / long) : .85; pen.fillText(SIGNS[Math.abs(col * 31 + row * 17 + (i ? 0 : Math.floor(s.turn * 6))) % SIGNS.length]!, col * CELL, row * CELL); }
});
const heart = (pen: Pen, s: number) => { pen.moveTo(0, s * .95); pen.bezierCurveTo(-s * 1.7, -s * .1, -s * .75, -s * 1.25, 0, -s * .4); pen.bezierCurveTo(s * .75, -s * 1.25, s * 1.7, -s * .1, 0, s * .95); };
const hearts = air(30_000, some, (pen, s, t, w, h, [colour]) => {
  s.y -= (9 + s.v * 15) * t; s.turn += t * (.7 + s.r * .6); wrap(s, w, h); const size = 3 + s.r * 5;
  pen.save(); pen.translate(s.x + Math.sin(s.turn) * s.sway, s.y); pen.rotate(Math.sin(s.turn) * .22); pen.fillStyle = colour!; pen.globalAlpha = .26 + s.r * .34; pen.beginPath(); heart(pen, size); pen.fill(); pen.restore();
});
/** They glide and beat their wings now and then, instead of falling. */
const butterflies = air(62_000, some, (pen, s, t, w, h, [first, , second]) => {
  s.turn += t * (.5 + s.v * .5); const way = s.kind === 1 ? -1 : 1; s.x += way * (12 + s.v * 14) * t; s.y += Math.sin(s.turn * 1.7) * 13 * t; wrap(s, w, h); const size = 5 + s.r * 4, beat = .3 + Math.abs(Math.sin(s.turn * 7)) * .7;
  pen.save(); pen.translate(s.x, s.y); pen.rotate(way * .5 + Math.sin(s.turn) * .2); pen.globalAlpha = .72;
  for (const side of [-1, 1]) { pen.save(); pen.scale(side * beat, 1); pen.fillStyle = first!; pen.beginPath(); pen.moveTo(0, 0); pen.bezierCurveTo(size * .5, -size * 1.5, size * 1.9, -size * 1.1, size * 1.25, -size * .05); pen.quadraticCurveTo(size * .6, size * .25, 0, 0); pen.fill(); pen.fillStyle = second!; pen.beginPath(); pen.moveTo(0, 0); pen.bezierCurveTo(size * 1.2, size * .1, size * 1.15, size * 1.2, size * .5, size * 1.05); pen.quadraticCurveTo(size * .1, size * .6, 0, 0); pen.fill(); pen.restore(); }
  pen.strokeStyle = first!; pen.lineWidth = 1.4; pen.lineCap = "round"; pen.beginPath(); pen.moveTo(0, -size * .55); pen.lineTo(0, size * .75); pen.stroke(); pen.restore();
});
/** The sky stays almost still, and a few cross it with a tail. */
const shooting = air(22_000, some, (pen, s, t, w, h, [colour]) => {
  s.turn += t * (1 + s.v); pen.fillStyle = colour!;
  if (s.r < .84) { pen.globalAlpha = .14 + (Math.sin(s.turn) + 1) * .28; pen.beginPath(); pen.arc(s.x, s.y, .8 + s.r * 1.2, 0, 6.3); pen.fill(); return; }
  const speed = 150 + s.v * 120; s.x -= speed * t; s.y += speed * .52 * t; if (s.x < -90 || s.y > h + 60) { s.x = w * (.25 + Math.random() * .95); s.y = -40 - Math.random() * h * .8; }
  const long = 46 + s.v * 44, tail = pen.createLinearGradient(s.x, s.y, s.x + long, s.y - long * .52); tail.addColorStop(0, colour!); tail.addColorStop(1, "transparent"); pen.strokeStyle = tail; pen.lineCap = "round"; pen.lineWidth = 2; pen.globalAlpha = .75; pen.beginPath(); pen.moveTo(s.x, s.y); pen.lineTo(s.x + long, s.y - long * .52); pen.stroke();
  pen.globalAlpha = .9; pen.beginPath(); pen.arc(s.x, s.y, 2.1, 0, 6.3); pen.fill();
});
const planets = air(56_000, some, (pen, s, t, w, h, [first, , second]) => {
  s.x += (3 + s.v * 6) * t; s.turn += t * .4; wrap(s, w, h, 22); const r = 3.5 + s.r * s.r * 8, y = s.y + Math.sin(s.turn) * 5;
  pen.save(); pen.translate(s.x, y); pen.rotate(-.35 + s.v * .3); pen.globalAlpha = .55; pen.fillStyle = s.kind === 1 ? second! : first!; pen.beginPath(); pen.arc(0, 0, r, 0, 6.3); pen.fill();
  if (s.kind === 0) { pen.strokeStyle = second!; pen.lineWidth = Math.max(1.2, r * .22); pen.beginPath(); pen.ellipse(0, 0, r * 1.85, r * .52, 0, -.35, Math.PI + .35); pen.stroke(); } else { pen.fillStyle = "#fff"; pen.globalAlpha = .22; pen.beginPath(); pen.arc(-r * .3, -r * .25, r * .32, 0, 6.3); pen.arc(r * .35, r * .3, r * .2, 0, 6.3); pen.fill(); } pen.restore();
});
/** A leaf of five points. */
const autumn = falling(27_000, (pen, s) => { pen.moveTo(-s * 1.15, 0); pen.lineTo(-s * .35, -s * .28); pen.lineTo(-s * .45, -s * .95); pen.lineTo(s * .08, -s * .52); pen.lineTo(s * .45, -s * .82); pen.lineTo(s * .5, -s * .3); pen.lineTo(s * 1.25, 0); pen.lineTo(s * .5, s * .3); pen.lineTo(s * .45, s * .82); pen.lineTo(s * .08, s * .52); pen.lineTo(-s * .45, s * .95); pen.lineTo(-s * .35, s * .28); }, true, true);
/** Squares of light that run along right angles, as in a board. */
const circuit = air(30_000, some, (pen, s, t, w, h, [colour]) => {
  s.turn += t * (.4 + s.v * .5); wrap(s, w, h); const x = Math.round(s.x / 24) * 24, y = Math.round(s.y / 24) * 24, long = 38 + Math.round(s.r * 3) * 24, down = s.kind === 1 ? -24 : 24, go = (s.turn % 6.3) / 6.3, all = long + 24 + 24;
  if (go < .01 && Math.random() < .2) { s.x = Math.random() * w; s.y = Math.random() * h; }
  pen.strokeStyle = colour!; pen.fillStyle = colour!; pen.lineWidth = 1.3; pen.globalAlpha = .2; pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x + long, y); pen.lineTo(x + long + 24, y + down); pen.lineTo(x + long + 48, y + down); pen.stroke();
  pen.globalAlpha = .32; for (const [cx, cy] of [[x, y], [x + long + 48, y + down]] as const) { pen.beginPath(); pen.arc(cx, cy, 2.6, 0, 6.3); pen.fill(); }
  const far = go * all, at = far < long ? [x + far, y] : far < long + 24 ? [x + far, y + (far - long) * Math.sign(down)] : [x + far, y + down]; pen.globalAlpha = .85; pen.beginPath(); pen.arc(at[0]!, at[1]!, 2, 0, 6.3); pen.fill();
});

export const AIRS = { snow, sparks, stars, fireflies, bubbles, leaves, petals, rain, dust, code, hearts, butterflies, shooting, planets, autumn, circuit } as const satisfies Readonly<Record<string, AirKind>>;
export type AirName = keyof typeof AIRS;
