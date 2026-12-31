/** Finding the document that a link leads to. Apart from docs-text.ts, because reading needs only this. */
/** The document that a link written in another one leads to, or null. */
export function linked(from: string, target: string): string | null {
  let to = target.split("#")[0]!.split("?")[0]!;
  try { to = decodeURIComponent(to); } catch { /* as it is written */ }
  if (!to || /^[a-z][\w+.-]*:/i.test(to)) return null;
  const steps = to.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const s of to.split("/")) { if (s === "..") { if (!steps.length) return null; steps.pop(); } else if (s && s !== ".") steps.push(s); }
  return steps.join("/") || null;
}
