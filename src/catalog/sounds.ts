/**
 * The three sounds of the Primorion, made here from a few notes: nothing was recorded or taken from somewhere else.
 * The program plays them from the files of programa/sons, made by `node scripts/sons.ts`. In the browser, the page makes them on the spot.
 * Pure code, shared with the interface.
 */
export const SOUNDS = {
  terminou: ["Terminou", "Um pedido, uma instalação ou uma resposta ficou pronta."],
  precisa: ["Precisa de você", "Uma aprovação, uma pergunta, um limite ou uma conta que caiu."],
  falhou: ["Algo falhou", "Um trabalho parou com erro."],
} as const;
export type Sound = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as readonly Sound[];
export const VOLUMES = { baixo: .3, medio: .6, alto: 1 } as const;
export type Volume = keyof typeof VOLUMES;

type Saved = Readonly<Record<string, string | undefined>>;
/** Kept with the other settings. Without a choice: on, in the middle, and also with the Primorion in front. */
export const soundChoice = (saved: Saved) => ({
  on: saved.sounds !== "off", quiet: saved.soundsFront === "off", volume: (Object.hasOwn(VOLUMES, saved.soundsVolume ?? "") ? saved.soundsVolume : "medio") as Volume,
  off: (saved.soundsOff ?? "").split(",").filter((s): s is Sound => Object.hasOwn(SOUNDS, s)),
});

/** When it begins and how long it rings, in seconds, its pitch and its strength. */
type Note = readonly [at: number, long: number, pitch: number, strength: number];
/** They differ in the way they go and in the rhythm, not only in the pitch: up, knocking, and down. */
const NOTES: Readonly<Record<Sound, readonly Note[]>> = {
  terminou: [[0, .34, 587.33, .8], [.13, .55, 880, 1]],
  precisa: [[0, .15, 783.99, .85], [.15, .15, 783.99, .85], [.32, .46, 1046.5, 1]],
  falhou: [[0, .3, 392, 1], [.19, .52, 277.18, 1]],
};
export const RATE = 22_050;
/** The sound as numbers from -1 to 1. Soft at the beginning and at the end, so that it never clicks. */
export function samples(sound: Sound, rate = RATE): Float32Array<ArrayBuffer> {
  const notes = NOTES[sound], out = new Float32Array(Math.ceil(Math.max(...notes.map(([at, long]) => at + long)) * rate));
  for (const [at, long, pitch, strength] of notes) for (let i = 0, from = Math.round(at * rate); i < long * rate && from + i < out.length; i++) {
    const t = i / rate, shape = Math.min(1, t / .008) * Math.exp(-t * 4.6 / long) * Math.min(1, (long - t) / .03), turn = 2 * Math.PI * pitch * t;
    out[from + i]! += .34 * strength * shape * (Math.sin(turn) + .22 * Math.sin(turn * 2) * Math.exp(-t * 14) + .07 * Math.sin(turn * 4) * Math.exp(-t * 30));
  }
  return out;
}
/** A WAV file: one channel of 16 bits. */
export function wav(sound: Sound): Uint8Array<ArrayBuffer> {
  const from = samples(sound), file = new DataView(new ArrayBuffer(44 + from.length * 2)), text = (at: number, t: string) => { for (let i = 0; i < t.length; i++) file.setUint8(at + i, t.charCodeAt(i)); };
  text(0, "RIFF"); file.setUint32(4, 36 + from.length * 2, true); text(8, "WAVEfmt "); file.setUint32(16, 16, true); file.setUint16(20, 1, true); file.setUint16(22, 1, true); file.setUint32(24, RATE, true); file.setUint32(28, RATE * 2, true); file.setUint16(32, 2, true); file.setUint16(34, 16, true); text(36, "data"); file.setUint32(40, from.length * 2, true);
  from.forEach((v, i) => file.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32_767), true));
  return new Uint8Array(file.buffer);
}
