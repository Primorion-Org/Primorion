/** The pieces that a theme made by a person can wear. They take the colour of the theme, or the one chosen for the piece. Nothing here is information. */
import type { CSSProperties } from "react";
import { WARDROBE, type Slot, type Worn } from "../../../catalog/wear.ts";
import { Hat, Lights, SideScene, Snow, Snowmen } from "./season.tsx";
import { Air, calm } from "./enfeites/palco.tsx";
import { across, at, cloud, floor, flower, place, top, tree, type Draw } from "./wear-kit.tsx";
import * as more from "./wear-more.tsx";
import { Critter, mini, Robot } from "./bonequinhos.tsx";
import { Shapes } from "./drawing.tsx";
import { GoldLights, Party, PartyHat, Sparks, Town } from "./newyear.tsx";

/** Now and then one of them falls. */
const Stars: Draw = p => <><span className="falls" aria-hidden="true" {...calm(p.still)}><i /><i /><i /></span><Air {...p} name="stars" /></>;
const Fireflies: Draw = p => <Air {...p} name="fireflies" />;
const Bubbles: Draw = p => <Air {...p} name="bubbles" />;
const Leaves: Draw = p => <Air {...p} name="leaves" />;
const Petals: Draw = p => <Air {...p} name="petals" />;
const Rain: Draw = p => <Air {...p} name="rain" />;

const Dust: Draw = p => <Air {...p} name="dust" />;
const Code: Draw = p => <Air {...p} name="code" />;

// --- On the symbol ---
const Crown = top("coroa", "0 0 34 26", <><path className="t" d="M3 21L1 7l8 5 8-10 8 10 8-5-2 14z" /><path className="t deep" d="M3 21h28v4H3z" /><g fill="#fff" opacity=".85"><circle cx="9" cy="17" r="1.500" /><circle cx="17" cy="16" r="2" /><circle cx="25" cy="17" r="1.500" /></g></>);
const Sprout = top("broto", "0 0 34 30", <><path d="M17 30q-1-9 0-15" fill="none" className="s" strokeWidth="2.200" strokeLinecap="round" /><path className="t" d="M17 17C5 18 2 10 2 4c9-1 15 4 15 13z" /><path className="t deep" d="M17 14c0-8 6-12 15-11 0 7-5 12-15 11z" /></>);
const Bow = top("laco", "0 0 38 24", <><path className="t" d="M18 12L3 3q-3 9 0 18zM20 12l15-9q3 9 0 18z" /><path className="t deep" d="M18 12L7 8q-1 4 0 8zM20 12l11-4q1 4 0 8z" /><rect className="t" x="14.500" y="7.500" width="9" height="9" rx="3" /></>);
const Moon = top("lua", "0 0 34 32", <><path className="t" d="M20 3a13 13 0 1011 17A11 11 0 0120 3z" /><path className="t deep" d="M28 4l1.500 3.500L33 9l-3.500 1.500L28 14l-1.500-3.500L23 9l3.500-1.500z" /></>);

const Wand = top("varinha", "0 0 34 34", <><path d="M6 31L18 15" fill="none" className="s" strokeWidth="3" strokeLinecap="round" /><path className="t" d="M21 2l2.800 6.200 6.800.700-5 4.600 1.400 6.700-6-3.400-6 3.400 1.400-6.700-5-4.600 6.800-.700z" /><path className="t pale" d="M5 8l1 2.500L8.500 11.500 6 12.500 5 15l-1-2.500L1.500 11.500 4 10.500zM30 22l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>);

// --- Across the menu ---
const Flags = across("bandeirinhas", i => <path className={`t ${["", "deep", "pale"][i % 3]}`} d="M-7.500-.500h15v16l-7.500-5-7.500 5z" />);
const Vine = across("ramos", i => <><path className="t" d="M0 0q-9 1-10 9 9 1 10-9z" /><path className="t deep" d="M0 0q9 2 9 11-9-1-9-11z" />{i % 2 === 0 && <circle className="t pale" cy="3" r="2.600" />}</>);
const Lanterns = across("lanternas", i => <><path className="s" fill="none" d="M0 0v3" /><ellipse className="halo" cy="10" rx="11" ry="10" /><ellipse className={`t ${i % 2 ? "deep" : ""}`} cy="10" rx="6.500" ry="6" /><path className="line" d="M-3-0v0M0 4v12M-3.400 5q-2 5 0 10M3.400 5q2 5 0 10" /><path className="t deep" d="M-3 3h6v1.800h-6zM-3 15.300h6V17h-6z" /></>);

// --- The free space of the menu ---
const Mountains = place("montanhas", <>{[[26, 30], [92, 14], [184, 22]].map(([x, y], i) => <path key={x} className="star" style={at(i * -1.1)} d={`M${x} ${y! - 4}l1.200 2.800 2.800 1.200-2.800 1.200-1.200 2.800-1.200-2.800L${x! - 4} ${y}l2.800-1.200z`} />)}<circle className="halo big" cx="146" cy="42" r="30" /><circle className="t pale" cx="146" cy="42" r="17" />{cloud(50, 40, 1, 0)}{cloud(160, 60, .7, -5)}
  <path className="t faint" d="M4 118l40-52 24 30 34-46 42 54 22-26 42 46z" /><path className="t" d="M8 126l46-46 30 30 30-40 48 48 22-18 22 28z" /><path className="snowcap" d="M54 80l11 11-6 2-6-4-6 4-4-2zM114 70l12 12-6 3-7-5-7 5-4-1z" /><path className="t deep" d="M4 122q34-14 74-5t74-1 56 8q6 8-10 12-86 13-176 1-20-4-18-15z" />{tree(26, 122, .62, true)}{tree(44, 126, .5)}{tree(176, 124, .66, true)}{tree(192, 127, .46)}</>);
const fish = (y: number, s: number, late: number, slow: number, deep: boolean) => <g key={y} className="swims" style={at(late, { "--for": `${slow}s` })}><g transform={`translate(0 ${y}) scale(${s})`}><path className={`t ${deep ? "deep" : "pale"}`} d="M16 0q-10-9-22-1l-8-6v14l8-6q12 8 22-1z" /><circle cx="9" cy="-1.500" r="1.500" fill="#1b2638" /></g></g>;
const weed = (x: number, high: number, deep: boolean, late: number) => <path key={x} className={`weed ${deep ? "deep" : ""}`} style={{ ...at(late), transformOrigin: `${x}px 128px` }} d={`M${x} 130q-7-${high * .25} 0-${high * .5}t0-${high * .5}`} />;
const Sea = place("mar", <>{fish(38, 1, 0, 15, false)}{fish(66, .7, -6, 19, true)}{fish(90, .85, -11, 17, false)}{[[40, -1], [96, -3.500], [150, -5]].map(([x, late]) => <circle key={x} className="bubble" cx={x} cy="116" r={2.500 + x! % 3} style={at(late!)} />)}
  {weed(26, 50, false, 0)}{weed(36, 34, true, -1)}{weed(170, 58, true, -.6)}{weed(182, 40, false, -1.600)}{weed(118, 26, false, -2)}<path className="t deep" d="M76 128q-2-16-12-20m12 12q2-14 12-20m-12 18q-8-2-14-1m14-7q9-1 13-5" fill="none" style={{ fill: "none", stroke: "currentColor", strokeWidth: 5, strokeLinecap: "round" }} /><path className="sand" d="M4 130q40-14 84-6t70-3 50 7q6 9-12 13-90 9-180 0-14-4-12-11z" /><path className="t pale" d="M140 122l3.200 6.300 7 1-5 5 1.200 7-6.400-3.300-6.300 3.300 1.200-7-5-5 7-1z" transform="translate(28 31) scale(.8)" /></>);
const Space = place("espaco", <>{[[20, 30], [52, 14], [84, 44], [120, 18], [186, 34], [198, 82], [14, 84], [150, 96]].map(([x, y], i) => <path key={x} className="star" style={at(i * -.7)} d={`M${x} ${y! - 4}l1.200 2.800 2.800 1.200-2.800 1.200-1.200 2.800-1.200-2.800L${x! - 4} ${y}l2.800-1.200z`} />)}
  <g className="drifts"><circle className="halo big" cx="146" cy="58" r="34" /><circle className="t" cx="146" cy="58" r="23" /><path className="t deep" d="M125 49q20 8 42 0a23 23 0 012 10q-22 9-46 1a23 23 0 012-11z" /><path className="ring" d="M116 68q-10 9 8 5 34-8 52-25 8-9-8-6" /></g>
  <g transform="translate(62 82) rotate(24)"><g className="cruises"><path className="flame-t" d="M-5 22q5 18 10 0z" /><path className="t deep" d="M-9 8l-8 13 9-1zM9 8l8 13-9-1z" /><path className="hull" d="M0-28q15 14 11 40l-3 10H-8l-3-10q-4-26 11-40z" /><path className="t" d="M0-28q7 7 9.800 17h-19.600Q-7-21 0-28z" /><circle className="t deep" r="5" cy="-1" /><circle r="2.800" cy="-1" fill="#dff1ff" /></g></g>
  <path className="t deep" d="M6 140q50-22 100-22t100 22q-100 14-200 0z" /><g className="t faint" opacity=".8"><ellipse cx="70" cy="130" rx="9" ry="2.600" /><ellipse cx="128" cy="127" rx="13" ry="3.200" /><ellipse cx="104" cy="137" rx="7" ry="2" /></g></>);
const Garden = place("jardim", <><circle className="halo big" cx="40" cy="36" r="26" /><circle className="t pale" cx="40" cy="36" r="14" />{cloud(120, 30, .9, -4)}<g className="flutters"><g transform="translate(120 62)"><path className="t deep wing" d="M0 0q-12-12-14-2t14 8z" /><path className="t wing" d="M0 0q12-12 14-2T0 6z" /><path d="M0-4v13" stroke="#2b3446" strokeWidth="1.600" strokeLinecap="round" /></g></g>
  <path className="t faint" d="M4 116q48-22 104-8t100-4v24H4z" /><path className="grass" d="M4 124q40-14 90-6t114-4q6 12-6 18-94 12-188 1-14-3-10-9z" />{flower(28, 126, .8, "", 0)}{flower(58, 130, 1, "deep", -1)}{flower(90, 128, .74, "pale", -2)}{flower(136, 130, .95, "", -.6)}{flower(166, 128, .8, "deep", -1.600)}{flower(190, 125, .66, "", -2.400)}</>);

const tower = (x: number, y: number, wide: number, tall: number, late: number) => <g key={x}><rect className="wall" x={x - wide / 2} y={y - tall} width={wide} height={tall} rx="2" /><path className="t" d={`M${x - wide / 2 - 4} ${y - tall + 1}L${x} ${y - tall - wide * 1.45}L${x + wide / 2 + 4} ${y - tall + 1}z`} /><path className="s" d={`M${x} ${y - tall - wide * 1.4}v-11`} fill="none" /><path className="t pale flag" style={{ ...at(late), transformOrigin: `${x}px 0` }} d={`M${x} ${y - tall - wide * 1.4 - 11}l12 3.500-12 3.500z`} /><path className="lit" style={at(late)} d={`M${x - 3.500} ${y - tall + 19}v-6a3.500 3.500 0 017 0v6z`} /></g>;
const Castle = place("castelo", <>{[[22, 34], [54, 16], [160, 20], [194, 44]].map(([x, y], i) => <path key={x} className="star" style={at(i * -.8)} d={`M${x} ${y! - 5}l1.500 3.500 3.500 1.500-3.500 1.500-1.500 3.500-1.500-3.500L${x! - 5} ${y}l3.500-1.500z`} />)}<ellipse className="halo big" cx="106" cy="76" rx="74" ry="56" />{cloud(38, 66, .9, 0)}{cloud(176, 74, .8, -5)}
  <path className="t faint" d="M4 134q50-26 102-24t102 22q-100 14-204 2z" />{tower(106, 118, 26, 62, 0)}{tower(74, 120, 20, 42, -1)}{tower(138, 120, 20, 42, -2)}<path className="wall" d="M62 122V96h6v5h7v-5h7v5h7v-5h7v5h7v-5h7v5h7v-5h7v5h7v-5h7v5h7v-5h6v26z" /><path className="t deep" d="M96 122v-9a10 10 0 0120 0v9z" /><path className="t pale" d="M98 122q-12 8-30 14h56q-10-6-10-14z" opacity=".8" />
  <path className="grass" d="M6 132q44-10 88-4 20 5 40 0 40-6 74 3 2 7-8 9-90 9-186 0-12-3-8-8z" />{flower(24, 134, .5, "", 0)}{flower(44, 137, .42, "pale", -1)}{flower(166, 136, .46, "deep", -.6)}{flower(188, 134, .54, "", -1.700)}</>);
const typed = (x: number, y: number, long: number, n: number, tone = "") => <rect key={n} className={`t types ${tone}`} x={x} y={y} width={long} height="4" rx="2" style={{ ...at(n * .7), transformOrigin: `${x}px 0` }} />;
const Terminal = place("terminal", <><ellipse className="halo big" cx="106" cy="78" rx="96" ry="58" /><path className="t deep" d="M8 134q48-8 98-8t98 8q-98 12-196 0z" opacity=".5" />
  <rect x="42" y="28" width="128" height="84" rx="9" fill="#1d2420" /><rect x="47" y="33" width="118" height="74" rx="5" fill="#070d09" /><g><circle cx="55" cy="40" r="2.200" fill="#e2596b" /><circle cx="62" cy="40" r="2.200" fill="#f0bf45" /><circle cx="69" cy="40" r="2.200" className="t" /></g>
  <path d="M54 52l4 3.500-4 3.500M54 88l4 3.500-4 3.500" className="s" fill="none" strokeLinecap="round" />{typed(63, 53.500, 46, 0)}{typed(63, 62.500, 74, 1, "deep")}{typed(63, 71.500, 34, 2, "deep")}{typed(63, 80.500, 60, 3, "pale")}<rect className="t cursor" x="63" y="87" width="6" height="9" rx="1" />
  <path d="M30 118q2-6 8-6h136q6 0 8 6l3 10q0 4-5 4H32q-5 0-5-4z" fill="#2a332d" /><path d="M42 118h128M40 123h132" stroke="#0b120d" strokeWidth="2.400" strokeDasharray="7 3" /><g><path d="M186 108h14v13q0 5-5 5h-4q-5 0-5-5z" className="t" /><path d="M200 111q7 0 6 5t-7 4" className="s" fill="none" strokeWidth="2" /><path className="steam" d="M191 104q-3-4 0-7t0-7" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" /></g></>);

// --- The floor of the first page ---
/** Twice as wide as the page, with the same drawing at each half, so that it goes on without a jump. */
const wave = (n: number, d: string) => <svg className={`wave w${n}`} viewBox="0 0 2400 120" preserveAspectRatio="none"><path d={d} /></svg>;
const swell = (y: number, high: number, half: number) => `M0 ${y}${Array.from({ length: 2400 / half }, (_, i) => `q${half / 2} ${i % 2 ? high : -high} ${half} 0`).join("")}V120H0z`;
const Waves = floor("ondas", <>{wave(1, swell(48, 40, 300))}{wave(2, swell(66, 32, 200))}{wave(3, swell(86, 26, 240))}</>);
const Meadow = floor("flores", <><svg className="ground" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 26Q160 4 330 22T660 18T960 24T1200 12V60H0z" /></svg>{Array.from({ length: 11 }, (_, i) => <svg key={i} className="bloom" viewBox="-20 -52 40 56" style={{ height: `${66 + (i * 37) % 52}px` }}>{flower(0, 2, 1, ["", "deep", "pale"][i % 3]!, i * -.7)}</svg>)}</>);
const Robots = floor("robos", <><svg className="ground" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 26Q160 4 330 22T660 18T960 24T1200 12V60H0z" /></svg><Robot n={0} /><Robot n={1} /><Robot n={2} /></>);

const Critters = floor("bichinhos", <><svg className="ground" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 26Q160 4 330 22T660 18T960 24T1200 12V60H0z" /></svg><Critter n={0} /><Critter n={1} /><Critter n={2} /></>);

/** The edge of the card is drawn by the style, with its name in a class. */
const Edge: Draw = () => <></>;
/** What the person brought. In the floor it repeats, so that a small drawing fills the line. */
const mine: Readonly<Partial<Record<Slot, (worn: Worn) => Draw>>> = {
  logo: w => () => <Shapes of={w.drawing!} className="topper proprio" />,
  crowd: w => floor("proprio", <><svg className="ground" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 26Q160 4 330 22T660 18T960 24T1200 12V60H0z" /></svg>{[0, 1, 2, 3].map(i => <span key={i} className="leans" style={at(i * -1.1)}><Shapes of={w.drawing!} /></span>)}</>),
};
const kept = new WeakMap<object, Draw>();
const ownOf = (slot: Slot, worn: Worn): Draw | undefined => { if (!worn.drawing || !mine[slot]) return undefined; let draw = kept.get(worn.drawing); if (!draw) { draw = mine[slot]!(worn); kept.set(worn.drawing, draw); } return draw; };
export const DRAWN: Readonly<Record<Slot, Readonly<Record<string, Draw>>>> = {
  air: { estrelas: Stars, cadentes: more.Shooting, planetinhas: more.Planets, vagalumes: Fireflies, bolhas: Bubbles, folhas: Leaves, outono: more.Autumn, petalas: Petals, borboletas: more.Butterflies, coracoes: more.Hearts, chuva: Rain, neve: Snow, brilhos: Dust, codigo: Code, circuito: more.Circuit, faiscas: Sparks },
  logo: { coroa: Crown, tiara: more.Tiara, coracao: more.Heart, rosa: more.Rose, borboleta: more.Butterfly, orelhas: more.Ears, planeta: more.Planet, antena: more.Antennas, broto: Sprout, laco: Bow, lua: Moon, varinha: Wand, gorro: Hat, chapeu: PartyHat },
  garland: { bandeirinhas: Flags, ramos: Vine, rosas: more.RoseLine, outono: more.AutumnLine, coracoes: more.HeartLine, estrelas: more.StarLine, planetas: more.PlanetLine, cabos: more.Panel, lanternas: Lanterns, luzes: Lights, douradas: GoldLights },
  side: { montanhas: Mountains, mar: Sea, noite: more.NightWoods, outono: more.AutumnWoods, dinossauros: more.Dinosaurs, espaco: Space, jardim: Garden, castelo: Castle, princesa: more.Princess, neon: more.Neon, terminal: Terminal, cidade: Town, vila: SideScene },
  mini,
  card: Object.fromEntries(Object.keys(WARDROBE.card.pieces).map(id => [id, Edge])),
  crowd: { ondas: Waves, flores: Meadow, rosas: more.RoseBed, cogumelos: more.Mushrooms, dinossauros: more.DinoBand, reino: more.Realm, planetas: more.Worlds, robos: Robots, bichinhos: Critters, bonecos: Snowmen, festa: Party },
};
/** One piece, in its colours. The wrapper has no box of its own, so each piece stays where its place puts it. */
export const Piece = ({ slot, worn, still }: { slot: Slot; worn: Worn; still: boolean }) => {
  const Draw = ownOf(slot, worn) ?? DRAWN[slot][worn.piece], two = worn.second || WARDROBE[slot].pieces[worn.piece]?.two;
  return Draw ? <span className="tinted" style={{ ...(worn.colour ? { "--tint": worn.colour } : {}), ...(two ? { "--two": two } : {}) } as CSSProperties}><Draw key={worn.piece} still={still || worn.still} much={worn.much} pace={worn.pace} {...(worn.colour ? { colour: worn.colour } : {})} /></span> : null;
};
