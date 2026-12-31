/** `node scripts/sons.ts`: writes the three sounds that the program carries. They come from the notes of src/catalog/sounds.ts. */
import { mkdirSync, writeFileSync } from "node:fs";
import { SOUND_IDS, wav } from "../src/catalog/sounds.ts";

const folder = new URL("../programa/sons/", import.meta.url);
mkdirSync(folder, { recursive: true });
for (const sound of SOUND_IDS) { const file = wav(sound); writeFileSync(new URL(`${sound}.wav`, folder), file); console.log(`${sound}.wav: ${file.length} bytes`); }
