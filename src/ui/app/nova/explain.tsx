/** What each part of the Biblioteca is for, in one sentence and three steps. The same piece in all of them. */
import "./explain.css";

type Step = readonly [does: string, how: string];
const WHAT = {
  fluxos: ["Fluxo é o caminho que um pedido segue", "Diz quem planeja, quem faz, quem confere e onde quem decide é você.", ["Escolha", "um pronto, ou monte o seu no Estúdio"], ["Use", "em um projeto: os próximos pedidos dele seguem este caminho"], ["Acompanhe", "cada etapa no pedido, e decida quando ele parar"]],
  agentes: ["Agente é um papel no trabalho", "A IA é a mesma. O agente diz do que ela cuida em cada etapa: planejar, escrever, testar ou revisar.", ["Escolha", "um pronto, um da Loja, ou crie o seu"], ["Ensine", "marcando as skills que ele deve seguir"], ["Coloque", "em uma etapa do fluxo, no Estúdio"]],
  skills: ["Skill é um jeito de fazer, escrito uma vez", "São regras e passos que a IA lê antes de trabalhar, para você não repetir em cada pedido.", ["Escreva", "as suas regras, ou pegue uma da Loja"], ["Ligue", "a skill aos agentes que devem seguir"], ["Pronto", "esses agentes leem a skill em cada etapa deles"]],
  mcps: ["MCP liga os agentes a outros programas", "Com ele, um agente pode ler as suas notas ou desenhar uma tela no FigCraft. É opcional: o Primorion trabalha bem sem nenhum.", ["Instale", "um que já está neste computador, ou um da Loja"], ["Teste", "para saber se ele abre e responde"], ["Em breve", "os agentes passam a usar. Nesta versão, eles ainda não usam"]],
  "loja/meus-itens": ["Aqui está tudo o que você tem", "O que você criou, o que instalou da Loja e o que veio com o programa, em um lugar só.", ["Veja", "o que é oficial, o que é seu e o que foi mudado"], ["Exporte", "um item em arquivo, para guardar ou mandar a alguém"], ["Volte atrás", "ao original, ou desinstale o que não usa"]],
} as const satisfies Readonly<Record<string, readonly [title: string, about: string, Step, Step, Step]>>;
export type Explained = keyof typeof WHAT;
export function Explain({ of }: { of: Explained }) {
  const [title, about, ...steps] = WHAT[of];
  return <section className="bib-box" aria-label={title}><div><h2>{title}</h2><p>{about}</p></div>
    <ol>{steps.map(([does, how], i) => <li key={does}><i aria-hidden="true">{i + 1}</i><span><b>{does}</b><small>{how}</small></span></li>)}</ol></section>;
}
