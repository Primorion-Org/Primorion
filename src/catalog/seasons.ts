/**
 * What a theme wears besides its colours, piece by piece. Every theme lists its pieces, and the person says for each one whether it
 * moves, stays still or is not there. The themes of the time of the year come with the Primorion and follow the day of the
 * computer: they go over whatever theme the person chose, and leave it as it was; a theme from the Loja will list its pieces in the same way. Pure code, shared with the interface.
 */
export const PLACES = { particulas: "Partículas", logo: "Logo", topo: "Topo da janela", menu: "Menu lateral", inicio: "Tela de início", rodape: "Rodapé", abertura: "Ao abrir", desligamento: "Ao desligar" } as const;
/** Where something can be, whatever the theme. One choice here is worth for the themes of the time of the year and for the ones of the person. */
export const SPOTS = {
  air: ["Fundo", "Neve, chuva, folhas e outras partículas."], logo: ["Em cima do símbolo", "Gorro, coroa e outros, ao lado do nome Primorion."], garland: ["Alto do menu", "Luzes e enfeites pendurados."],
  side: ["Paisagem do menu", "O desenho no espaço livre do menu. Vale também para o personagem do menu recolhido."], card: ["Início", "A borda do pedido."], crowd: ["Rodapé do Início", "Os personagens e as flores embaixo."], opening: ["Ao abrir e desligar", "A cena dos temas de época."],
} as const;
export type Spot = keyof typeof SPOTS;
export type Piece = Readonly<{ id: string; place: keyof typeof PLACES; spot: Spot; name: string; about: string; /** It has something that moves. */ moves: boolean }>;
export type Theme = Readonly<{ id: string; name: string; pieces: readonly Piece[] }>;
export type Season = Theme & Readonly<{ /** [month, day], both included. It may cross the turn of the year. */ from: readonly [number, number]; to: readonly [number, number]; when: string; /** The last day, in words. */ until: string }>;
export const SEASONS: readonly Season[] = [{
  id: "natal", name: "Natal", from: [12, 1], to: [12, 30], when: "de 1º a 30 de dezembro", until: "30 de dezembro",
  pieces: [
    { id: "neve", place: "particulas", spot: "air", name: "Neve", about: "Cai atrás dos cartões, em todas as telas.", moves: true },
    { id: "gorro", place: "logo", spot: "logo", name: "Gorro", about: "Em cima do símbolo.", moves: false },
    { id: "luzes", place: "menu", spot: "garland", name: "Luzes", about: "O fio que pisca no alto do menu.", moves: true },
    { id: "paisagem", place: "menu", spot: "side", name: "Paisagem", about: "No espaço livre do menu.", moves: true },
    { id: "cartao", place: "inicio", spot: "card", name: "Neve no cartão", about: "Na borda do campo de pedido.", moves: false },
    { id: "bonecos", place: "rodape", spot: "crowd", name: "Bonecos de neve", about: "Embaixo, na tela Início.", moves: true },
    { id: "abertura", place: "abertura", spot: "opening", name: "Cena de abertura", about: "Enquanto o Primorion abre.", moves: true },
    { id: "despedida", place: "desligamento", spot: "opening", name: "Cena de despedida", about: "Enquanto o Primorion desliga.", moves: true },
  ],
}, {
  id: "ano-novo", name: "Ano-novo", from: [12, 31], to: [1, 6], when: "de 31 de dezembro a 6 de janeiro", until: "6 de janeiro",
  pieces: [
    { id: "faiscas", place: "particulas", spot: "air", name: "Faíscas", about: "Sobem devagar atrás dos cartões, em todas as telas.", moves: true },
    { id: "chapeu", place: "logo", spot: "logo", name: "Chapéu de festa", about: "Em cima do símbolo.", moves: false },
    { id: "douradas", place: "menu", spot: "garland", name: "Luzes douradas", about: "O fio de estrelas no alto do menu, com o ano que começa pendurado.", moves: true },
    { id: "cidade", place: "menu", spot: "side", name: "Cidade", about: "Com fogos suaves e um Feliz Ano Novo, no espaço livre do menu.", moves: true },
    { id: "serpentina", place: "inicio", spot: "card", name: "Serpentina no cartão", about: "Na borda do campo de pedido.", moves: false },
    { id: "turma", place: "rodape", spot: "crowd", name: "Turma da festa", about: "Embaixo, na tela Início.", moves: true },
    { id: "abertura", place: "abertura", spot: "opening", name: "Cena de abertura", about: "Enquanto o Primorion abre.", moves: true },
    { id: "despedida", place: "desligamento", spot: "opening", name: "Cena de despedida", about: "Enquanto o Primorion desliga.", moves: true },
  ],
}];
const plus = (day: Date, days: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
/** The Sunday of Easter, by the rule of the Gregorian calendar. */
export function easter(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const at = h + l - 7 * m + 114;
  return new Date(year, Math.floor(at / 31) - 1, at % 31 + 1);
}
const secondSunday = (year: number, month: number) => new Date(year, month - 1, 8 + (7 - new Date(year, month - 1, 1).getDay()) % 7);
type Span = readonly [from: Date, to: Date];
const fixed = (fm: number, fd: number, tm: number, td: number) => (year: number): Span => [new Date(year, fm - 1, fd), new Date(year, tm - 1, td)];
/** Every time of the year that has, or will have, a theme. The ones that move are counted, never written down. */
const TIMES: readonly (readonly [id: string, name: string, span: (year: number) => Span])[] = [
  ["ano-novo", "Ano-novo", y => [new Date(y - 1, 11, 31), new Date(y, 0, 6)]], ["carnaval", "Carnaval", y => [plus(easter(y), -51), plus(easter(y), -46)]], ["pascoa", "Páscoa", y => [plus(easter(y), -3), easter(y)]],
  ["maes", "Dia das Mães", y => [plus(secondSunday(y, 5), -6), secondSunday(y, 5)]], ["junina", "Festa junina", fixed(6, 12, 6, 29)], ["pais", "Dia dos Pais", y => [plus(secondSunday(y, 8), -6), secondSunday(y, 8)]],
  ["independencia", "Independência", fixed(9, 7, 9, 7)], ["programador", "Dia do Programador", y => [new Date(y, 0, 256), new Date(y, 0, 256)]],
  ["criancas", "Dia das Crianças", fixed(10, 12, 10, 12)], ["halloween", "Halloween", fixed(10, 24, 10, 31)], ["natal", "Natal", fixed(12, 1, 12, 30)],
];
/** The day itself, for the calendar: what it is called and when it falls. */
const DAYS: Readonly<Record<string, readonly [string, ((year: number) => Date) | null]>> = {
  "ano-novo": ["Virada do ano", y => new Date(y - 1, 11, 31)], carnaval: ["Terça de Carnaval", y => plus(easter(y), -47)], pascoa: ["Domingo de Páscoa", easter], maes: ["Segundo domingo de maio", y => secondSunday(y, 5)],
  junina: ["São João", y => new Date(y, 5, 24)], pais: ["Segundo domingo de agosto", y => secondSunday(y, 8)], independencia: ["Independência do Brasil", y => new Date(y, 8, 7)], programador: ["O dia 256 do ano", y => new Date(y, 0, 256)],
  criancas: ["Dia das Crianças", y => new Date(y, 9, 12)], halloween: ["Dia das Bruxas", y => new Date(y, 9, 31)], natal: ["Dia do Natal", y => new Date(y, 11, 25)],
};
export type Occasion = Readonly<{ id: string; name: string; from: Date; to: Date; /** What the date is, and its day when it has one. */ told: string; day: Date | null; /** `soon`: there is no drawing of it yet. */ state: "now" | "next" | "later" | "soon" }>;
/** The whole year from a day on: the one of now first, and each of the others the next time it comes. */
export function calendar(day: Date): readonly Occasion[] {
  const today = new Date(day.getFullYear(), day.getMonth(), day.getDate()), ready = new Set(SEASONS.map(s => s.id));
  const all = TIMES.map(([id, name, span]) => { const [from, to] = [0, 1, 2].map(n => span(today.getFullYear() + n)).find(([, end]) => end >= today)!, [told, when] = DAYS[id]!; return { id, name, from, to, told, day: when ? when(to.getFullYear()) : null }; }).sort((a, b) => +a.from - +b.from);
  const next = all.find(o => ready.has(o.id) && o.from > today);
  return all.map(o => ({ ...o, state: !ready.has(o.id) ? "soon" : o.from <= today ? "now" : o === next ? "next" : "later" }));
}

export function seasonOf(day: Date): Season | null {
  const at = (day.getMonth() + 1) * 100 + day.getDate();
  return SEASONS.find(({ from, to }) => { const a = from[0] * 100 + from[1], b = to[0] * 100 + to[1]; return a <= b ? at >= a && at <= b : at >= a || at <= b; }) ?? null;
}
/**
 * What to tell when the program opens. Everybody hears once: that the theme arrived or, with the themes off, that it can
 * be turned on. Closed, it does not come back. `seen` is the key of the last one told.
 */
export function noticeOf(saved: Saved, day: Date, seen: string): Readonly<{ season: Season; off: boolean; key: string }> | null {
  const season = seasonOf(day);
  if (!season) return null;
  const off = saved.season === "off", year = day.getFullYear() - (day.getMonth() + 1 < season.from[0] ? 1 : 0), key = `${season.id}-${year}`;
  return seen !== key ? { season, off, key } : null;
}
export const SHOWS = ["on", "still", "off"] as const;
export type Show = (typeof SHOWS)[number];
type Saved = Readonly<Record<string, string | undefined>>;
/** Kept as `natal.neve=still,natal.gorro=off`. What is not written is on, so a new piece of a theme shows up by itself. */
const written = (saved: Saved) => new Map((saved.pieces ?? "").split(",").filter(Boolean).map(p => p.split("=") as [string, Show]));
/** The choice for a place, if there is one. Kept with the others as `lugar.air=still`. */
const ruled = (saved: Saved, spot: Spot): Show | undefined => written(saved).get(`lugar.${spot}`);
/** What the screen marks for a place. A choice made before, for one theme only, still counts until the place is chosen. */
export const showAt = (saved: Saved, spot: Spot): Show => ruled(saved, spot) ?? SEASONS.flatMap(s => s.pieces.filter(p => p.spot === spot).map(p => written(saved).get(`${s.id}.${p.id}`))).find(v => v && v !== "on") ?? "on";
/** Hidden in the place: neither the theme of the time of the year nor the one of the person shows there. */
export const hiddenAt = (saved: Saved, spot: Spot) => ruled(saved, spot) === "off";
export const showOf = (saved: Saved, theme: string, piece: string): Show => { const spot = SEASONS.find(s => s.id === theme)?.pieces.find(p => p.id === piece)?.spot; return (spot && ruled(saved, spot)) ?? written(saved).get(`${theme}.${piece}`) ?? "on"; };
/** What the theme of the person does in a place. */
export const ownShow = (saved: Saved, spot: Spot, still: boolean): Show => ruled(saved, spot) ?? (still ? "still" : "on");
export function choosePlace(saved: Saved, spot: string, show: Show): string | null {
  if (!Object.hasOwn(SPOTS, spot)) return null;
  const all = written(saved);
  // The place now speaks for every theme, so what was chosen for one of them leaves.
  for (const s of SEASONS) for (const p of s.pieces) if (p.spot === spot) all.delete(`${s.id}.${p.id}`);
  if (show === "on") all.delete(`lugar.${spot}`); else all.set(`lugar.${spot}`, show);
  return [...all].map(([k, v]) => `${k}=${v}`).join(",");
}
/** `piece` empty: every piece of the theme that is not hidden. */
export function choosePiece(saved: Saved, theme: string, piece: string, show: Show): string | null {
  const found = SEASONS.find(s => s.id === theme), all = written(saved);
  if (!found || (piece && !found.pieces.some(p => p.id === piece))) return null;
  for (const p of found.pieces) if (piece ? p.id === piece : p.moves && all.get(`${theme}.${p.id}`) !== "off") { if (show === "on") all.delete(`${theme}.${p.id}`); else all.set(`${theme}.${p.id}`, show); }
  return [...all].map(([k, v]) => `${k}=${v}`).join(",");
}
/** Outside the interface: `auto` does what Windows asks. */
export const motionOf = (saved: Saved): "auto" | "on" | "still" => saved.motion === "off" ? "still" : saved.motion === "system" ? "auto" : "on";
/** For the pages that appear before or after the interface. `auto` does what Windows asks. */
function sceneIn(saved: Saved, season: Season, piece: "abertura" | "despedida"): "auto" | Show {
  const show = saved.season === "off" ? "off" : showOf(saved, season.id, piece);
  return show !== "on" ? show : motionOf(saved);
}
/** The scene of the theme of that day. */
export function sceneOf(saved: Saved, piece: "abertura" | "despedida", day: Date): "auto" | Show {
  const season = seasonOf(day);
  return season ? sceneIn(saved, season, piece) : "off";
}
/** Kept by the desktop program, which opens before anybody can ask: opening and closing of every season, in the order of SEASONS. The page picks by the day. */
export const scenesOf = (saved: Saved): string => SEASONS.flatMap(s => [sceneIn(saved, s, "abertura"), sceneIn(saved, s, "despedida")]).join("-");
