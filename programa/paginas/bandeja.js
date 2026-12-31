document.documentElement.dataset.theme = location.hash.startsWith("#escuro") ? "escuro" : "claro";
const ask = what => window.open(`http://acao.harness/bandeja/${what}`);
for (const button of document.querySelectorAll("button")) button.addEventListener("click", () => ask(button.dataset.pede));
addEventListener("keydown", e => { if (e.key === "Escape") ask("fechar"); });
document.fonts.ready.then(() => { document.title = `bandeja ${Math.ceil(document.getElementById("caixa").getBoundingClientRect().height)}`; });
// A window of a program: no menu of the browser, no printing, no loading again without wanting, nothing carried by the mouse.
addEventListener("contextmenu", e => e.preventDefault());
addEventListener("dragstart", e => e.preventDefault());
addEventListener("keydown", e => { const key = e.key.toLowerCase(); if (["f5", "f7"].includes(key) && !e.ctrlKey || e.ctrlKey && !e.shiftKey && ["a", "p", "s", "r", "u", "j", "o"].includes(key)) e.preventDefault(); });
