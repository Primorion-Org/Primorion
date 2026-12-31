/**
 * What a theme made by a person wears besides its colours: one piece for each place, picked among the ones drawn by the Primorion.
 * In two places the person can bring a drawing of their own. It is kept as a list of shapes and numbers, read by drawing.ts, so a
 * file from someone else still brings no image, no address and no code.
 * Pure code, shared with the interface.
 */
import { parseDrawing, type Drawing } from "./drawing.ts";
export type Slot = "air" | "logo" | "garland" | "side" | "mini" | "card" | "crowd";
/** `none`: the person asked for nobody there, which is not the same as not having chosen. `tint`: the person can give it a colour. `two`: it has a second tone, and this is the one it comes with. `own`: brought by the person. */
export type Offer = Readonly<{ name: string; group: string; moves: boolean; tint: boolean; two?: string; own?: true; none?: true }>;
const NATURE = "Natureza", SKY = "Céu e espaço", TALE = "Conto", PARTY = "Festa e frio", TECH = "Tecnologia", SIMPLE = "Simples", MINE = "Seu";
const piece = (name: string, group: string, moves = true, tint = true, two?: string): Offer => ({ name, group, moves, tint, ...(two ? { two } : {}) });
const OWN: Offer = { name: "Desenho próprio", group: MINE, moves: false, tint: true, own: true };
export const WARDROBE: Readonly<Record<Slot, Readonly<{ name: string; about: string; pieces: Readonly<Record<string, Offer>> }>>> = {
  air: { name: "Partículas", about: "Atrás dos cartões, em todas as telas.", pieces: {
    estrelas: piece("Estrelas", SKY), cadentes: piece("Estrelas cadentes", SKY), planetinhas: piece("Planetas", SKY, true, true, "#f0b84a"), folhas: piece("Folhas", NATURE), outono: piece("Folhas de outono", NATURE, true, true, "#e0972f"), petalas: piece("Pétalas", NATURE), borboletas: piece("Borboletas", NATURE, true, true, "#f2b84b"), vagalumes: piece("Vaga-lumes", NATURE), chuva: piece("Chuva", NATURE), bolhas: piece("Bolhas", NATURE),
    brilhos: piece("Pó de fada", TALE), coracoes: piece("Corações", TALE), neve: piece("Neve", PARTY), faiscas: piece("Faíscas", PARTY), codigo: piece("Código caindo", TECH), circuito: piece("Pontos ligados", TECH) } },
  logo: { name: "Em cima do símbolo", about: "Ao lado do nome Primorion.", pieces: {
    coroa: piece("Coroa", TALE, false), tiara: piece("Tiara", TALE, false, true, "#7fd6f2"), varinha: piece("Varinha", TALE, false), laco: piece("Laço", TALE, false), coracao: piece("Coração", TALE, false), broto: piece("Broto", NATURE, false), rosa: piece("Rosa", NATURE, false, true, "#4f9a5a"), borboleta: piece("Borboleta", NATURE, false, true, "#f2b84b"), orelhas: piece("Orelhas", NATURE, false, true, "#f4b8c6"), lua: piece("Lua", SKY, false), planeta: piece("Planeta", SKY, false, true, "#f0b84a"), antena: piece("Antenas", TECH, false, true, "#f0b84a"),
    gorro: piece("Gorro", PARTY, false, false), chapeu: piece("Chapéu de festa", PARTY, false, false), proprio: OWN } },
  garland: { name: "Alto do menu", about: "Um enfeite pendurado sobre os botões.", pieces: {
    bandeirinhas: piece("Bandeirinhas", PARTY), lanternas: piece("Lanternas", PARTY), luzes: piece("Luzes coloridas", PARTY, true, false), douradas: piece("Luzes douradas", PARTY, true, false), ramos: piece("Ramos", NATURE), rosas: piece("Rosas", NATURE, true, true, "#4f9a5a"), outono: piece("Folhas de outono", NATURE, true, true, "#e0972f"), coracoes: piece("Corações", TALE, true, true, "#f2b84b"), estrelas: piece("Estrelas", SKY, true, true, "#f0b84a"), planetas: piece("Planetas", SKY, true, true, "#f0b84a"), cabos: piece("Luzes de painel", TECH, true, true, "#f0b84a") } },
  side: { name: "Paisagem do menu", about: "No espaço livre, embaixo. Some quando não cabe.", pieces: {
    montanhas: piece("Montanhas", NATURE), jardim: piece("Jardim", NATURE), mar: piece("Fundo do mar", NATURE), noite: piece("Floresta à noite", NATURE, true, true, "#ffd977"), outono: piece("Bosque de outono", NATURE, true, true, "#e0972f"), dinossauros: piece("Vale dos dinossauros", NATURE, true, true, "#e2793f"), castelo: piece("Castelo", TALE), princesa: piece("Princesa no castelo", TALE, true, true, "#f0b84a"), espaco: piece("Espaço", SKY), neon: piece("Cidade neon", TECH, true, true, "#23d3ee"), terminal: piece("Terminal", TECH),
    cidade: piece("Cidade com fogos", PARTY, true, false), vila: piece("Vila na neve", PARTY, true, false) } },
  mini: { name: "Menu recolhido", about: "Um personagem só, acima da Loja, quando o menu está recolhido. Some quando não cabe.", pieces: {
    nenhum: { name: "Nenhum", group: MINE, moves: false, tint: false, none: true },
    pinheiro: piece("Pinheirinho", NATURE), flor: piece("Florzinha", NATURE, true, true, "#ffd561"), borboleta: piece("Borboletinha", NATURE, true, true, "#f2b84b"), peixe: piece("Peixinho", NATURE), coruja: piece("Coruja", NATURE), folha: piece("Folhinha", NATURE), cogumelo: piece("Cogumelo", NATURE, true, true, "#fff3df"), nuvem: piece("Nuvenzinha", NATURE), caracol: piece("Caracol", NATURE), dino: piece("Dinossauro", NATURE, true, true, "#e2793f"), filhote: piece("Dino bebê", NATURE, true, true, "#e2793f"),
    foguete: piece("Foguete", SKY, true, false), planeta: piece("Planeta", SKY, true, true, "#f0b84a"), menina: piece("Princesa", TALE, true, true, "#f0b84a"), dragao: piece("Dragãozinho", TALE, true, true, "#f0b84a"), cavaleiro: piece("Cavaleiro", TALE, true, true, "#f0b84a"), robo: piece("Robô", TECH), lampada: piece("Lâmpada", TECH), xicara: piece("Xícara de café", SIMPLE), lapis: piece("Lápis", SIMPLE),
    boneco: piece("Boneco de neve", PARTY, true, false), estrela: piece("Estrela da festa", PARTY, true, false), balao: piece("Balão", PARTY, true, false) } },
  card: { name: "Borda do pedido", about: "Em cima do cartão da tela Início.", pieces: {
    brilho: piece("Brilho", SIMPLE, false), perolas: piece("Pérolas", TALE, false), renda: piece("Renda", TALE, false), coracoes: piece("Corações", TALE, false), estrelas: piece("Estrelas", SKY, false), folhagem: piece("Folhagem", NATURE, false), ondinhas: piece("Ondinhas", NATURE, false), trilha: piece("Trilha de circuito", TECH, false), neve: piece("Neve", PARTY, false, false), serpentina: piece("Serpentina", PARTY, false, false) } },
  crowd: { name: "Rodapé do Início", about: "Embaixo, na tela Início.", pieces: {
    ondas: piece("Ondas", NATURE), flores: piece("Campo de flores", NATURE), rosas: piece("Roseiral", NATURE, true, true, "#4f9a5a"), cogumelos: piece("Cogumelos", NATURE, true, true, "#fff3df"), bichinhos: piece("Bichinhos", NATURE), dinossauros: piece("Dinossauros", NATURE, true, true, "#e2793f"), reino: piece("Turma do reino", TALE, true, true, "#f0b84a"), planetas: piece("Planetas", SKY, true, true, "#f0b84a"), robos: piece("Robôs", TECH), bonecos: piece("Bonecos de neve", PARTY, true, false), festa: piece("Turma da festa", PARTY, true, false), proprio: { ...OWN, moves: true } } },
};
export const SLOTS = Object.keys(WARDROBE) as readonly Slot[];
/** `colour` empty: the one of the theme. `second`: the other tone, only when the person changed it. `much` and `pace` only matter for the particles. */
export type Worn = Readonly<{ piece: string; still: boolean; colour: string; second?: string; much: 1 | 2 | 3; pace: 1 | 2 | 3; drawing?: Drawing }>;
export type Wear = Readonly<Partial<Record<Slot, Worn>>>;
export const wornNew = (piece: string): Worn => ({ piece, still: false, colour: "", much: 2, pace: 2 });

/** What came in a file or from the screen. An unknown place or piece is dropped: the theme still works without it. */
export function parseWear(input: unknown): Wear {
  if (!input || typeof input !== "object") return {};
  const tone = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : "";
  const level = (v: unknown): 1 | 2 | 3 => v === 1 || v === 3 ? v : 2;
  return Object.fromEntries(SLOTS.flatMap(slot => {
    const v = (input as Record<string, any>)[slot], offer = typeof v?.piece === "string" && Object.hasOwn(WARDROBE[slot].pieces, v.piece) ? WARDROBE[slot].pieces[v.piece] : undefined;
    const drawing = offer?.own ? parseDrawing(v.drawing) : null, second = offer?.two ? tone(v.second) : "";
    if (!offer || (offer.own && !drawing)) return [];
    return [[slot, { piece: v.piece, still: offer.moves && v.still === true, colour: offer.tint ? tone(v.colour) : "", ...(second ? { second } : {}), much: level(v.much), pace: level(v.pace), ...(drawing ? { drawing } : {}) }]];
  }));
}
/** The first one of each landscape. */
const LIVES: Readonly<Record<string, string>> = { montanhas: "pinheiro", jardim: "flor", mar: "peixe", noite: "coruja", outono: "folha", dinossauros: "dino", castelo: "dragao", princesa: "menina", espaco: "foguete", neon: "robo", terminal: "robo", cidade: "estrela", vila: "boneco" };
/** Who stays in the closed menu. A theme that does not say it, as the ones made before this existed, has the first one of its landscape, in the same colours. */
export function miniOf(wear: Wear | undefined): Worn | undefined {
  if (wear?.mini) return WARDROBE.mini.pieces[wear.mini.piece]?.none ? undefined : wear.mini;
  const side = wear?.side, id = side && LIVES[side.piece], offer = id && WARDROBE.mini.pieces[id];
  return side && id && offer ? { ...wornNew(id), still: side.still, ...(offer.tint ? { colour: side.colour } : {}), ...(offer.two && side.second ? { second: side.second } : {}) } : undefined;
}
/** In words, for whoever reads before installing. */
export const wearNames = (wear: Wear | undefined): readonly string[] => SLOTS.flatMap(s => { const w = wear?.[s]; return w && !WARDROBE[s].pieces[w.piece]!.none ? [`${WARDROBE[s].name}: ${WARDROBE[s].pieces[w.piece]!.name}`] : []; });
