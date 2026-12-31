/** The image of each project: the state only says its version, and each one is asked once, when something shows it. */
import { useSyncExternalStore } from "react";
import { api } from "../api.ts";

let versions: Readonly<Record<string, string>> = {}, raw = "";
const kept = new Map<string, string | null>(), listeners = new Set<() => void>(), listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const tell = () => { for (const l of listeners) l(); };
export function knowImages(settings: string | undefined): void { if (settings === undefined || settings === raw) return; raw = settings; try { versions = JSON.parse(settings); } catch { versions = {}; } tell(); }
function imageOf(id: string): string | null {
  const version = versions[id]; if (!version) return null; const key = `${id} ${version}`, now = kept.get(key);
  if (now === undefined) { kept.set(key, null); api<{ image: string | null }>(`projects/${id}/image`).then(r => { kept.set(key, r.image); tell(); }, () => kept.delete(key)); }
  return now ?? null;
}
export const useImage = (id: string) => useSyncExternalStore(listen, () => imageOf(id));
export const hasImage = (id: string) => !!versions[id];

export const CANNOT = "Não consegui abrir esta imagem. Use PNG, JPG, WebP, ICO ou SVG, até 5 MB.";
/** Drawn again in a small square, whole and without cutting: only this drawing is kept, and never the file. */
export function drawSmall(data: string): Promise<string> {
  return new Promise((done, fail) => {
    const image = new Image(); image.onerror = () => fail(new Error(CANNOT));
    image.onload = () => {
      const side = 128, w = image.naturalWidth || side, h = image.naturalHeight || side, by = Math.min(side / w, side / h), canvas = document.createElement("canvas"); canvas.width = canvas.height = side;
      try { const pen = canvas.getContext("2d")!; pen.imageSmoothingQuality = "high"; pen.drawImage(image, (side - w * by) / 2, (side - h * by) / 2, w * by, h * by); done(canvas.toDataURL("image/png")); } catch { fail(new Error(CANNOT)); }
    };
    image.src = data;
  });
}
export async function readImage(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error(CANNOT);
  return drawSmall(await new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(new Error(CANNOT)); r.readAsDataURL(file); }));
}
