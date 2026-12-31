/** Asks before leaving a text that was not saved. The screen around calls it before showing something else. */
let guard: ((then: () => void) => void) | null = null;
export const guardDocs = (by: typeof guard): void => { guard = by; };
export const docsAsk = (): boolean => guard !== null;
export const leaveDocs = (then: () => void): void => { if (guard) guard(then); else then(); };
