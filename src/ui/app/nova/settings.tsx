import { lazy, Suspense } from "react";
import { Settings } from "../operations.tsx";
import { Head, Sections } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Computer, Toolbox } from "./computer.tsx";
import { Skeleton } from "./motion.tsx";
import "./connections.css";

/** Brought only when its page opens. */
const Connections = lazy(() => import("./connections.tsx").then(m => ({ default: m.Connections })));

type Page = Readonly<{ key: string; label: string; about: string; icon: IconName; sections: readonly string[] }>;
const PAGES: readonly Page[] = [
  { key: "geral", icon: "gear", label: "Geral", about: "Como o programa abre e como um pedido começa.", sections: ["conf-programa", "conf-execucoes"] },
  { key: "aparencia", icon: "palette", label: "Aparência", about: "Claro ou escuro, tema, animações e temas de época.", sections: ["conf-aparencia", "conf-cores", "conf-tamanho", "conf-espaco", "conf-largura", "conf-movimento", "conf-epoca"] },
  { key: "sons", icon: "sound", label: "Sons", about: "Um toque quando algo termina, precisa de você ou falha.", sections: ["conf-sons"] },
  { key: "ias", icon: "spark", label: "IAs", about: "Ative ou desative cada IA e escolha onde ela trabalha.", sections: ["conf-ias"] },
  { key: "diagnostico", icon: "tools", label: "Diagnóstico", about: "Confere se este computador tem o que o Primorion e as IAs precisam.", sections: [] },
  { key: "ferramentas", icon: "box", label: "Ferramentas", about: "Programas opcionais, que ajudam no dia a dia ou que o seu projeto pede.", sections: [] },
  { key: "conexoes", icon: "loop", label: "Conexões", about: "Os seus bancos de dados na conversa, e outras IAs suas, como o Claude e o Codex, pedindo coisas ao Primorion.", sections: [] },
  { key: "backup", icon: "data", label: "Backup", about: "Uma cópia das suas escolhas, para guardar ou levar.", sections: ["conf-backup"] },
  { key: "atualizacao", icon: "download", label: "Atualização", about: "A versão que você usa e como as novas chegam.", sections: ["conf-atualizacao"] },
];
/** `start`: what the Diagnóstico opens with, as `liberar-codex`. The motion used to have a page of its own. */
export function SettingsPage({ id, start }: { id?: string | undefined; start?: string | undefined }) {
  const page = PAGES.find(p => p.key === (id === "animacoes" ? "aparencia" : id)) ?? PAGES[0]!;
  return <><Head icon="gear" title="Configurações" sub="O Primorion do seu jeito, neste computador. Cada escolha vale na hora." /><div className="settings">
    <nav aria-label="Configurações">{PAGES.map(p => <a key={p.key} href={`#/configuracoes/${p.key}`} aria-current={p === page ? "page" : undefined}><Icon name={p.icon} />{p.label}</a>)}</nav>
    <div className="stack" key={page.key}><header className="settings-title"><h2>{page.label}</h2><p>{page.about}</p></header>{page.key === "diagnostico" ? <Computer start={start} /> : page.key === "ferramentas" ? <Toolbox /> : page.key === "conexoes" ? <Suspense fallback={<Skeleton rows={4} label="Abrindo as conexões" />}><Connections /></Suspense> : <Sections.Provider value={page.sections}><Settings /></Sections.Provider>}</div></div></>;
}
