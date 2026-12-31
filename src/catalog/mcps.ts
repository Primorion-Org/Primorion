/**
 * The MCPs that the Primorion knows how to connect. Each one was read in the page of who makes it, on 26/12/2026; the source is beside it.
 * Being here means that the settings were checked, not that somebody guarantees the program of others. The version is fixed on purpose:
 * a new one only comes after it is looked at again. Whenever the MCP offers it, it starts only reading. Pure data, shared with the interface.
 */
import { slugify } from "./parts.ts";
export type McpField = Readonly<{
  key: string; label: string; /** Where the person finds it, step by step. */ help: string; example: string; secret: boolean; optional?: boolean;
  /** `env` and `header` go by name. `arg` is one more argument. `url` fills `{key}` in the address. `program` is the folder of the program that opens it. */
  where: "env" | "header" | "arg" | "url" | "program"; /** Written around the value, as in `Bearer {}`. */ shape?: string; folder?: boolean;
  /** What a right value looks like, and what to say when it does not. */ check?: readonly [pattern: string, message: string]; link?: string;
}>;
export type McpLaunch =
  | Readonly<{ transport: "npx"; package: string; args: readonly string[]; /** The oldest Node.js that opens it. */ node: string }>
  | Readonly<{ transport: "program"; program: string; args: readonly string[] }>
  | Readonly<{ transport: "http"; url: string }>;
export type McpOffer = Readonly<{
  id: string; name: string; summary: string; about: string; group: McpGroup; maker: string; /** Made by the owner of the service itself. */ official: boolean; site: string; /** The day it opened and answered in a real Windows, with the account or the folder of a person. */ tested?: string;
  /** Null when there is no way to connect from here; `why` says it. */ launch: McpLaunch | null; why?: string;
  needs: readonly string[]; fields: readonly McpField[]; can: readonly string[]; risk: string;
  /** It answers before it looks at the key, so connecting does not prove that the key is right. */ late?: boolean;
}>;
export const MCP_GROUPS = ["Banco de dados", "Notas e documentos", "Código", "Navegador", "Design", "Arquivos"] as const;
export type McpGroup = (typeof MCP_GROUPS)[number];

const NODE = (v: string) => `Node.js ${v} ou mais novo, instalado no Windows`;
const bearer = (field: Omit<McpField, "where" | "shape" | "secret"> & Readonly<{ optional?: boolean }>): McpField => ({ ...field, where: "header", shape: "Bearer {}", secret: true });

export const MCPS: readonly McpOffer[] = [
  // neon.com/docs/ai/neon-mcp-server: address, header and `readonly`. The npm package of Neon is deprecated in favour of the address.
  { id: "neon", name: "Neon", group: "Banco de dados", maker: "Neon", official: true, site: "https://neon.com/docs/ai/neon-mcp-server", tested: "29/12/2026",
    summary: "Consulta os seus bancos Postgres do Neon.", about: "Para quem tem o banco Postgres hospedado no Neon. Quem oferece o MCP é o Neon, e não o Postgres.",
    launch: { transport: "http", url: "https://mcp.neon.tech/mcp?readonly=true" }, needs: ["Uma conta no Neon", "Internet"],
    fields: [bearer({ key: "Authorization", label: "Chave do Neon", example: "napi_...", help: "No site do Neon, abra as configurações da sua conta, entre em API keys e crie uma chave. Ela aparece uma vez só: copie na hora.", link: "https://neon.com/docs/manage/api-keys", check: ["^\\S{20,}$", "A chave do Neon é um código longo, sem espaços."] })],
    can: ["Ver projetos, bancos e tabelas", "Ler dados com consultas"], risk: "Configurado para só ler. A chave dá acesso à sua conta do Neon: quem tiver a chave entra nela." },
  // README of mongodb-mcp-server 3.6.0 (npm): MDB_MCP_CONNECTION_STRING and --readOnly.
  { id: "mongodb", name: "MongoDB", group: "Banco de dados", maker: "MongoDB", official: true, site: "https://github.com/mongodb-js/mongodb-mcp-server",
    summary: "Consulta os seus bancos MongoDB, no computador ou no Atlas.", about: "Usa aquele link grande de conexão, com o usuário, a senha e o endereço do banco.",
    launch: { transport: "npx", package: "mongodb-mcp-server@3.6.0", args: ["--readOnly"], node: "20.19.0" }, needs: [NODE("20.19"), "O link de conexão do banco", "Internet, para baixar na primeira vez"],
    fields: [{ key: "MDB_MCP_CONNECTION_STRING", label: "Link de conexão", secret: true, where: "env", example: "mongodb+srv:" + "//usuario:senha@cluster.mongodb.net/meubanco", help: "No Atlas, abra o cluster, clique em Connect, escolha Drivers e copie o link. Troque <password> pela senha do usuário do banco.", check: ["^mongodb(\\+srv)?://(?!.*<[^>]*>)\\S+$", "O link começa com mongodb:// ou mongodb+srv:// e não pode ter <password> no meio: troque pela senha."] }],
    can: ["Ver bancos e coleções", "Procurar e contar documentos"], late: true, risk: "Configurado para só ler. Prefira um usuário do banco que também só possa ler." },
  // supabase.com/docs/guides/getting-started/mcp: address, `read_only`, `project_ref` and the token in the header.
  { id: "supabase", name: "Supabase", group: "Banco de dados", maker: "Supabase", official: true, site: "https://supabase.com/docs/guides/getting-started/mcp",
    summary: "Consulta um projeto seu do Supabase.", about: "Fica preso a um projeto só, o que você informar aqui.",
    launch: { transport: "http", url: "https://mcp.supabase.com/mcp?project_ref={project_ref}&read_only=true" }, needs: ["Uma conta no Supabase", "Internet"],
    fields: [{ key: "project_ref", label: "Código do projeto", secret: false, where: "url", example: "abcdefghijklmnopqrst", help: "No painel do Supabase, abra o projeto e entre em Project Settings. É o Project ID. Ele também aparece no endereço da página, depois de /project/.", check: ["^[a-z0-9]{8,40}$", "O código tem só letras minúsculas e números, sem o endereço do site."] },
      bearer({ key: "Authorization", label: "Token de acesso", example: "sbp_...", help: "No painel do Supabase, clique na sua foto, em Account preferences, Access Tokens, e gere um token.", link: "https://supabase.com/dashboard/account/tokens", check: ["^\\S{20,}$", "O token é um código longo, sem espaços."] })],
    can: ["Ver tabelas e a estrutura do banco", "Ler dados", "Procurar na documentação"], risk: "Configurado para só ler e só um projeto. O token em si abre a sua conta inteira: guarde bem." },
  // docs.oracle.com, SQLcl 25.3 user guide, 3.4 and 3.5: `sql -mcp`, SQLcl 25.2 or newer, Java 17 or 21, connection saved with -savepwd.
  { id: "oracle", name: "Oracle", group: "Banco de dados", maker: "Oracle", official: true, site: "https://docs.oracle.com/en/database/oracle/sql-developer-command-line/25.3/sqcug/preparing-your-environment.html",
    summary: "Consulta bancos Oracle pelo SQLcl.", about: "O SQLcl é um programa da própria Oracle. A senha do banco fica guardada nele, e não no Primorion.",
    launch: { transport: "program", program: "sql", args: ["-mcp"] }, needs: ["SQLcl 25.2 ou mais novo", "Java 17 ou 21", "Uma conexão salva no SQLcl, com a senha"],
    fields: [{ key: "pasta", label: "Pasta do SQLcl", secret: false, where: "program", folder: true, optional: true, example: "C:\\sqlcl", help: "A pasta onde você descompactou o SQLcl. Ela tem outra dentro, chamada bin. Deixe vazio se o comando sql já funciona no seu terminal." }],
    can: ["Ver as conexões salvas", "Rodar consultas e comandos no banco"], risk: "Este MCP pode mudar dados, se o usuário do banco puder. Salve no SQLcl uma conexão com um usuário que só leia." },
  // npm marks @modelcontextprotocol/server-postgres as archived and unmaintained, with no security guarantees.
  { id: "postgres", name: "PostgreSQL em geral", group: "Banco de dados", maker: "Comunidade", official: false, site: "https://github.com/modelcontextprotocol/servers-archived",
    summary: "Para um Postgres que não é do Neon nem do Supabase.", about: "O Postgres não faz um MCP próprio.", launch: null, why: "O MCP que existia para qualquer Postgres foi abandonado por quem fazia, sem garantia de segurança. Enquanto não houver outro de confiança, use o do Neon ou o do Supabase, se o seu banco for de lá.",
    needs: [], fields: [], can: [], risk: "" },
  // community.obsidian.md/plugins/obsidian-local-rest-api: built-in MCP at https://127.0.0.1:27124/mcp/ with the key in the header.
  { id: "obsidian", name: "Obsidian", group: "Notas e documentos", maker: "coddingtonbear, da comunidade", official: false, site: "https://community.obsidian.md/plugins/obsidian-local-rest-api",
    summary: "Lê e busca nas suas notas.", about: "O Obsidian não faz um MCP próprio. Este é um plugin da comunidade, o Local REST API, que já traz um.",
    launch: { transport: "http", url: "https://127.0.0.1:27124/mcp/" }, needs: ["O Obsidian aberto", "O plugin Local REST API instalado e ligado nele"],
    fields: [bearer({ key: "Authorization", label: "Chave do plugin", example: "Um código de letras e números", help: "No Obsidian, abra Configurações, Local REST API e copie a chave (API Key).", check: ["^\\S{16,}$", "A chave é um código longo, sem espaços."] })],
    can: ["Ler e buscar notas", "Criar, mudar e apagar notas"], risk: "O plugin não tem um modo de só leitura: ele também pode mudar e apagar notas. Tenha uma cópia do seu cofre de notas." },
  // README of @notionhq/notion-mcp-server 2.7.0 (npm): NOTION_TOKEN of an internal integration.
  { id: "notion", name: "Notion", group: "Notas e documentos", maker: "Notion", official: true, site: "https://github.com/makenotion/notion-mcp-server",
    summary: "Lê as páginas do Notion que você liberar.", about: "Só enxerga as páginas que você ligar à integração.",
    launch: { transport: "npx", package: "@notionhq/notion-mcp-server@2.7.0", args: [], node: "18.0.0" }, needs: [NODE("18"), "Uma integração interna no Notion", "Internet"],
    fields: [{ key: "NOTION_TOKEN", label: "Chave da integração", secret: true, where: "env", example: "ntn_...", help: "Em notion.so/profile/integrations, crie uma integração interna e copie a chave. Marque só Read content, para ela só ler. Depois, na aba Access, escolha as páginas.", link: "https://www.notion.so/profile/integrations", check: ["^(ntn_|secret_)\\S{10,}$", "A chave do Notion começa com ntn_."] }],
    can: ["Buscar e ler páginas", "Mudar páginas, se a integração permitir"], late: true, risk: "O que ele pode fazer depende do que você marcar na integração. Marque só Read content para ele não mudar nada." },
  // github.com/github/github-mcp-server and docs/remote-server.md: address, /readonly and the token in the header.
  // docs.github.com, "Managing your personal access tokens": the address that opens the page already filled in.
  { id: "github", name: "GitHub", group: "Código", maker: "GitHub", official: true, site: "https://github.com/github/github-mcp-server", tested: "27/12/2026",
    summary: "Vê os seus repositórios, problemas e pedidos de mudança.", about: "Usa um token que você cria no GitHub e pode apagar quando quiser.",
    launch: { transport: "http", url: "https://api.githubcopilot.com/mcp/readonly" }, needs: ["Uma conta no GitHub", "Internet"],
    fields: [bearer({ key: "Authorization", label: "Token do GitHub", example: "github_pat_...", help: "Clique em “Abrir a página”: o GitHub abre com o nome, o prazo de 90 dias e as permissões de leitura já marcados. Escolha os repositórios, clique em Generate token, copie e cole aqui.", link: "https://github.com/settings/personal-access-tokens/new?name=Primorion&description=Somente+leitura%2C+para+o+Primorion&expires_in=90&contents=read&issues=read&pull_requests=read", check: ["^(github_pat_|gh[a-z]_)\\S{20,}$", "O token do GitHub começa com github_pat_ ou ghp_."] })],
    can: ["Ler código e arquivos", "Ver problemas e pedidos de mudança"], risk: "Configurado para só ler. Dê ao token só os repositórios necessários." },
  // README of @upstash/context7-mcp 4.9.20 (npm): address and optional key.
  { id: "context7", name: "Context7", group: "Código", maker: "Upstash", official: true, site: "https://context7.com",
    summary: "Traz a documentação atual de bibliotecas de programação.", about: "Ajuda a IA a não usar informação velha. Funciona sem conta, com um limite por mês.",
    launch: { transport: "http", url: "https://mcp.context7.com/mcp" }, needs: ["Internet"],
    fields: [bearer({ key: "Authorization", label: "Chave do Context7", optional: true, example: "ctx7sk-...", help: "Opcional. Com uma conta em context7.com, a chave fica no painel (dashboard) e aumenta o limite.", link: "https://context7.com/dashboard", check: ["^\\S{10,}$", "A chave é um código, sem espaços."] })],
    can: ["Achar uma biblioteca", "Ler a documentação dela"], late: true, risk: "O que for perguntado vai para o serviço do Context7." },
  // README of @sentry/mcp-server 4.9.0 (npm): SENTRY_AUTH_TOKEN.
  { id: "sentry", name: "Sentry", group: "Código", maker: "Sentry", official: true, site: "https://mcp.sentry.dev",
    summary: "Vê os erros que o seu sistema registrou no Sentry.", about: "Para quem já usa o Sentry para acompanhar erros.",
    launch: { transport: "npx", package: "@sentry/mcp-server@4.9.0", args: [], node: "22.15.0" }, needs: [NODE("22.15"), "Uma conta no Sentry", "Internet"],
    fields: [{ key: "SENTRY_AUTH_TOKEN", label: "Token do Sentry", secret: true, where: "env", example: "sntryu_...", help: "No Sentry, abra as configurações da sua conta, entre em Auth Tokens (ou Personal Tokens) e crie um token só com permissões de leitura.", check: ["^\\S{20,}$", "O token é um código longo, sem espaços."] }],
    can: ["Ver projetos e erros", "Fazer o que o token permitir"], late: true, risk: "O que ele pode mudar depende das permissões do token. Crie um só de leitura." },
  // README of @playwright/mcp 0.0.88 (npm): --headless and --isolated.
  { id: "navegador", name: "Navegador (Playwright)", group: "Navegador", maker: "Microsoft", official: true, site: "https://github.com/microsoft/playwright-mcp", tested: "27/12/2026",
    summary: "Abre páginas em um navegador separado do seu.", about: "Usa um navegador vazio, sem as suas senhas nem as suas contas, e esquece tudo ao fechar.",
    launch: { transport: "npx", package: "@playwright/mcp@0.0.88", args: ["--headless", "--isolated"], node: "20.0.0" }, needs: [NODE("20"), "O Google Chrome instalado", "Internet"],
    fields: [], can: ["Abrir páginas e ler o que aparece", "Clicar, preencher e tirar fotos da tela"], risk: "Ele abre qualquer site que for pedido, e uma página pode tentar enganar a IA com um texto escondido." },
  // developers.figma.com/docs/figma-mcp-server/local-server-installation: address, how to turn on and who can.
  { id: "figma", name: "Figma", group: "Design", maker: "Figma", official: true, site: "https://developers.figma.com/docs/figma-mcp-server/local-server-installation",
    summary: "Lê os desenhos abertos no Figma deste computador.", about: "Conversa com o Figma instalado aqui, sem chave. O jeito pela internet pede para entrar na conta pelo navegador, e isso ainda não dá para fazer por aqui.",
    launch: { transport: "http", url: "http://127.0.0.1:3845/mcp" }, needs: ["O programa do Figma aberto, em um arquivo de Design", "No Dev Mode (Shift+D), Enable desktop MCP server ligado", "Um plano pago do Figma, com lugar Dev ou Full"],
    fields: [], can: ["Ler telas e componentes do arquivo aberto"], risk: "Enxerga o arquivo que estiver aberto no Figma." },
  // README of @modelcontextprotocol/server-filesystem 2.6.0 (npm): --read-only and the folder as an argument.
  { id: "arquivos", name: "Uma pasta do computador", group: "Arquivos", maker: "Projeto MCP", official: true, site: "https://github.com/modelcontextprotocol/servers", tested: "27/12/2026",
    summary: "Lê os arquivos de uma pasta que você escolher.", about: "Fica preso à pasta escolhida. Serve para documentos que não estão no projeto.",
    launch: { transport: "npx", package: "@modelcontextprotocol/server-filesystem@2.6.0", args: ["--read-only"], node: "24.0.0" }, needs: [NODE("24"), "Internet, para baixar na primeira vez"],
    fields: [{ key: "pasta", label: "Pasta", secret: false, where: "arg", folder: true, example: "C:\\Documentos\\Pesquisa", help: "O caminho completo da pasta. Escolha uma sem senhas nem documentos pessoais." }],
    can: ["Listar, ler e procurar arquivos da pasta"], risk: "Configurado para só ler. Tudo o que estiver na pasta pode ser lido." },
];
export const mcpOffer = (id: string): McpOffer | undefined => MCPS.find(m => m.id === id);
/** What will open or be called, for whoever wants to see it. Never with a value. */
/** The one of the computer that came from this one of the Loja. The name says it, as for the other items. */
export const mcpHere = <T extends Readonly<{ body: Readonly<{ name: string }> }>>(m: Pick<McpOffer, "name">, all: readonly T[]): T | undefined => all.find(x => slugify(x.body.name) === slugify(m.name));
export function mcpCommand(m: McpOffer): string {
  if (!m.launch) return "";
  if (m.launch.transport === "http") return m.launch.url;
  const args = [...m.launch.args, ...m.fields.filter(f => f.where === "arg").map(f => `<${f.label}>`)].join(" ");
  return m.launch.transport === "npx" ? `npx ${m.launch.package} ${args}`.trim() : `${m.launch.program} ${args}`.trim();
}
export type McpProblem = Readonly<{ what: string; todo: string }>;
export type McpResult = Readonly<{ ok: boolean; at: number; server: string; tools: readonly Readonly<{ name: string; about: string }>[]; problem: McpProblem | null }>;
/** What a screen may know. Secrets are only said to be there. */
export type McpReady = McpOffer & Readonly<{ command: string; /** Something is kept here for it. */ saved: boolean; /** The values that are not secret. */ values: Readonly<Record<string, string>>; kept: readonly string[]; result: McpResult | null }>;
/** The first problem of what was typed, by field. The same on the screen and in the server. */
export function mcpFault(f: McpField, value: string, kept = false): string {
  const v = value.trim();
  if (!v) return f.optional || kept ? "" : `Preencha: ${f.label}.`;
  if (v.length > 4000 || /[\u0000-\u001f\u007f]/.test(v)) return `${f.label}: tire as quebras de linha e os espaços do fim.`;
  if (f.where === "arg" && v.startsWith("-")) return `${f.label}: não pode começar com um traço.`;
  if (f.where === "header" && /[^\x21-\x7e]/.test(v)) return `${f.label}: tem espaço ou acento no meio. Copie de novo.`;
  return f.check && !new RegExp(f.check[0]).test(v) ? f.check[1] : "";
}
