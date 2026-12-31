/** Where a document lives. The editor writes and reads only through this, so it does not know who keeps the file. Here it is the server of the Primorion. */
import type { DocumentList, OpenDocument } from "../../../integrations/documents.ts";
import { api, type ApiError } from "../api.ts";
import type { At } from "./docs-draft.ts";

/** What a `save` that did not happen says: the file that is there now, or a question to be answered first. */
export type Refused = Error & Readonly<{ data?: Readonly<{ now?: OpenDocument; convert?: boolean; secret?: boolean }> | undefined }>;
export type Disk = Readonly<{
  open: (at: At) => Promise<OpenDocument>;
  /** Whether it is still the version that is `known`. Null: there was no answer. */
  look: (at: At, known: string) => Promise<OpenDocument | "same" | "gone" | null>;
  save: (at: At, what: Readonly<{ text: string; version: string; convert: boolean; sure: boolean }>) => Promise<OpenDocument>;
  create: (at: At, text: string) => Promise<OpenDocument>;
  /** What was saved goes back, or forward `again`. */
  undo: (at: At, version: string, again: boolean) => Promise<OpenDocument>;
  rename: (at: At, version: string, name: string) => Promise<OpenDocument>;
  erase: (at: At, version: string) => Promise<unknown>;
}>;
export function diskOf(base: string): Disk {
  const only = ({ part, path }: At): At => ({ part, path }), send = (what: string, at: At, more: object = {}) => api<OpenDocument>(`${base}/${what}`, { ...only(at), ...more });
  return {
    open: at => send("open", at), save: (at, what) => send("save", at, what), create: (at, text) => send("create", at, { text }), undo: (at, version, again) => send("undo", at, { version, again }), rename: (at, version, name) => send("rename", at, { version, name }), erase: (at, version) => send("erase", at, { version }),
    look: async (at, known) => {
      try { const found = await api<OpenDocument | Readonly<{ same: true }>>(`${base}/open`, { ...only(at), known }); return "same" in found ? "same" : found; }
      // Only the file is missing, and not the whole folder.
      catch (e) { return (e as ApiError).data && (await api<DocumentList>(base).catch(() => null))?.status === "loaded" ? "gone" : null; }
    },
  };
}
