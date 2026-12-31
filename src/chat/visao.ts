/** Which attachments each AI takes, up to how much, and what is said when it does not. Pure code, shared with the interface. */
export type Sight = Readonly<{
  kinds: readonly ("imagem" | "pdf")[];
  /** `pasta`: it opens the file in the folder of the question. `junto`: the picture goes inside the question. */ way: "pasta" | "junto";
  /** Pictures in one question. */ many?: number; /** Bytes of each picture. A bigger one is made smaller by the screen, before it leaves. */ most?: number;
  /** The longest side, in points. Only for who thinks on this computer: each point costs memory. */ side?: number; /** Without this, PNG, JPG and WebP. */ types?: readonly string[];
}>;
type File = Readonly<{ kind: string }>;
export const PICTURES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
/** What of these files this AI does not take, in one sentence. Empty when all of them go. A text goes to any AI, as words. */
export function refusal(ai: Readonly<{ name: string; model?: string | undefined; sees?: Sight | undefined }>, files: readonly File[]): string {
  const no = (["imagem", "pdf"] as const).filter(k => files.some(f => f.kind === k) && !ai.sees?.kinds.includes(k)).map(k => k === "pdf" ? "PDF" : k), many = ai.sees?.many;
  if (no.length) return `${ai.model ? `O modelo ${ai.model} (${ai.name})` : ai.name} não lê ${no.join(" nem ")}.`;
  return many && files.filter(f => f.kind === "imagem").length > many ? `${ai.name} recebe até ${many} ${many === 1 ? "imagem" : "imagens"} por mensagem.` : "";
}
export const readsWhat = (sees: Sight | undefined): string => !sees ? "" : sees.kinds.includes("pdf") ? "lê imagem e PDF" : "lê imagem";
