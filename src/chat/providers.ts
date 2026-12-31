/**
 * The services that answer in the conversation with a key of the person. A closed list: the key goes only to these addresses.
 * Every fact has the official page and the day it was read there. What the pages do not say is `null`, and the screen says
 * “não informado”. The numbers are only a first guess: what the service answers in each request is worth more. Pure code, shared with the interface.
 */
export type Fact = Readonly<{ text: string | null; /** The official page. */ from: string; /** The day of the copy of that page that was read, or the day of the reading when the copy has no day. */ on: string }>;
export type Limits = Readonly<{ /** Requests and tokens. */ minute: number | null; day: number | null; minuteTokens: number | null; dayTokens: number | null }>;
export type KeyedAi = Readonly<{
  id: string; name: string; company: string; /** “ao Google”, for the sentences that say where it goes. */ sentTo: string; /** Our own sign: never the logo of the company. */ sign: readonly [letters: string, colour: string];
  /** Where the key is asked for, and how. */ site: string; steps: readonly string[]; /** How a key of it begins, only to help who pasted another thing. */ prefix: string;
  /** The address of the API, without a bar at the end. */ base: string;
  /** In order of preference. The first one that the service has today is the recommended. */ recommended: readonly string[]; /** Why it is the one: only what is in the facts below. */ why: string;
  /** The ones that the official page says are free. Null: the page does not tell one by one. */ free: Readonly<{ only: "list"; ids: readonly string[] }> | null;
  limits: Limits; /** The clock by which the day turns. Null: the service does not say. */ zone: string | null; /** In words, when the day renews. */ renews: string;
  /** Which of its models read a picture, by the official page, and up to how much. What its own list of models says is worth more, see `readsImages`. */
  images: Readonly<{ /** The whole name, or how it begins when it ends in `*`. */ models: readonly string[]; many: number; /** Bytes of each one. */ most: number; /** About how many tokens each one takes. */ tokens: number; fact: Fact }>;
  /** In one line, what matters most before choosing it. */ good: string; care: string;
  facts: Readonly<{ limits: Fact; size: Fact; training: Fact; use: Fact; signup: Fact }>;
}>;
const NOTHING: Limits = { minute: null, day: null, minuteTokens: null, dayTokens: null };

export const KEYED: readonly KeyedAi[] = [
  { id: "groq", name: "Groq", company: "Groq", sentTo: "à Groq", sign: ["Gq", "#c2410c"], site: "https://console.groq.com",
    steps: ["Abra console.groq.com e crie a conta com o seu e-mail.", "No menu, entre em “API Keys”.", "Crie uma chave, dê o nome “Primorion” e copie. Ela só aparece uma vez."], prefix: "gsk_",
    base: "https://api.groq.com/openai/v1", recommended: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"], why: "Entre os que a Groq libera de graça com limite conhecido, começamos pelo maior.", free: null,
    limits: { minute: 10, day: 100, minuteTokens: 8000, dayTokens: 200_000 }, zone: null, renews: "aos poucos, contando de cada mensagem",
    // The page: 20 MB in a request with an image, up to 3 images and 2048 tokens each in qwen3.8. The other one is a limited preview. With 8 thousand tokens a minute, more than 2 rarely fit.
    images: { models: ["qwen/qwen3.8-27b", "meta-models/muse-spark-open"], many: 3, most: 2_500_000, tokens: 2048, fact: { text: "Leem imagem: qwen/qwen3.8-27b, até 3 por mensagem e cerca de 2 mil tokens cada uma, e muse-spark-open, só para quem a Groq liberou.", from: "https://console.groq.com/docs/vision", on: "2026-12-29" } },
    good: "Não usa o que você escreve para treinar, e diz quanto resta da cota.", care: "O limite por minuto é pequeno: em conversa longa, ela espera a vez.",
    facts: {
      limits: { text: "10 pedidos por minuto e 100 por dia; 8 mil tokens por minuto e 200 mil por dia, nos modelos gpt-oss e qwen3.8. A página mostra os planos em uma tabela só. O que vale é o que a Groq responde a cada mensagem.", from: "https://console.groq.com/docs/rate-limits", on: "2026-12-27" },
      size: { text: "Até 131 mil tokens no modelo, mas o limite por minuto corta antes: cerca de 8 mil por mensagem.", from: "https://console.groq.com/docs/models", on: "2026-12-27" },
      training: { text: "Não treina com o que você envia, a menos que você autorize. Pode guardar por até 30 dias para investigar falhas e abuso.", from: "https://console.groq.com/docs/legal/services-agreement", on: "2026-12-28" },
      use: { text: "O contrato diz que é para quem desenvolve e para empresas, não para consumo pessoal, e pede 18 anos ou mais.", from: "https://console.groq.com/docs/legal/services-agreement", on: "2026-12-28" },
      signup: { text: null, from: "https://groq.com/pricing", on: "2026-12-28" },
    } },
  { id: "google-ai", name: "Google AI Studio", company: "Google", sentTo: "ao Google", sign: ["Ga", "#1a56c4"], site: "https://aistudio.google.com/apikey",
    steps: ["Abra aistudio.google.com/apikey e entre com a sua conta do Google.", "Aceite os termos. Na primeira vez, o Google já cria um projeto e uma chave.", "Se não houver chave, clique em “Create API key”. Copie a chave."], prefix: "",
    base: "https://generativelanguage.googleapis.com/v1beta/openai", recommended: ["gemini-3.5-flash", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.1-flash-lite"], why: "É da linha rápida mais nova que entra no plano grátis do Google.",
    free: { only: "list", ids: ["gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-3-flash-preview", "gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-flash-lite-preview-09-2025"] },
    limits: NOTHING, zone: "America/Los_Angeles", renews: "à meia-noite da Califórnia",
    // The pages: every Gemini reads images, and the whole question stays under 20 MB: 5 of 2,5 MB, as text of base 64, are 17. The way of the OpenAI, that we use, says nothing of PDF there. The tokens are a guess: they change with the size.
    images: { models: ["gemini-*", "gemma-4-*"], many: 5, most: 2_500_000, tokens: 1600, fact: { text: "Todos os modelos Gemini leem imagem, e os Gemma 4 também. A mensagem inteira pode ter até 20 MB.", from: "https://ai.google.dev/gemini-api/docs/image-understanding", on: "2026-11-02" } },
    good: "Aceita conversas longas. No plano grátis, o Google usa o que você envia.", care: "No plano grátis, o Google usa o que você envia para melhorar os produtos dele, e pessoas podem ler. Não use com dados de clientes.",
    facts: {
      limits: { text: "Por minuto e por dia, mas a página não diz os números: eles aparecem na sua conta, em aistudio.google.com/rate-limit.", from: "https://ai.google.dev/gemini-api/docs/rate-limits", on: "2026-11-02" },
      size: { text: null, from: "https://ai.google.dev/gemini-api/docs/rate-limits", on: "2026-11-02" },
      training: { text: "No plano grátis, usa o que você envia para melhorar os produtos dele, e pessoas podem ler. O próprio Google pede para não enviar nada pessoal, sensível ou confidencial.", from: "https://ai.google.dev/gemini-api/terms", on: "2026-12-28" },
      use: { text: "Para uso profissional ou de empresa, não para consumo pessoal. Pede 18 anos ou mais.", from: "https://ai.google.dev/gemini-api/terms", on: "2026-12-28" },
      signup: { text: null, from: "https://ai.google.dev/gemini-api/docs/api-key", on: "2026-11-02" },
    } },
  { id: "nvidia", name: "NVIDIA", company: "NVIDIA", sentTo: "à NVIDIA", sign: ["Nv", "#3f7a12"], site: "https://build.nvidia.com",
    steps: ["Abra build.nvidia.com e crie a conta. Ela entra no programa de desenvolvedores, que é grátis.", "Escolha qualquer modelo e clique em “Get API Key”.", "Copie a chave. A mesma serve para todos os modelos."], prefix: "nvapi-",
    base: "https://integrate.api.nvidia.com/v1", recommended: ["openai/gpt-oss-120b", "deepseek-ai/deepseek-v4-flash", "meta/llama-3.3-70b-instruct"], why: "É grande e de uso geral. A lista da NVIDIA também traz modelos que já saíram do ar, por isso o Primorion testa antes de usar.", free: null,
    limits: NOTHING, zone: null, renews: "não informado",
    // Only the ones whose own page, in docs.api.nvidia.com/nim/reference, shows a picture in the question. Those pages say no size; the one of another model (nvidia-vila-infer) takes up to 180 KB inside the question, so this stays under that already as text of base 64. The tokens are a guess.
    images: { models: ["moonshotai/kimi-k2.6", "google/gemma-3-27b-it", "mistralai/mistral-medium-3.5-128b", "mistralai/mistral-large-3-675b-instruct-2512", "minimaxai/minimax-m3.1-flash"], many: 5, most: 134_000, tokens: 1600, fact: { text: "Leem imagem, pela página de cada um: kimi-k2.6, gemma-3-27b-it, mistral-medium-3.5, mistral-large-3 e minimax-m3.1-flash. Fotos grandes são diminuídas antes de ir.", from: "https://docs.api.nvidia.com/nim/reference/google-gemma-3-27b-it-infer", on: "2026-12-29" } },
    good: "Tem muitos modelos grandes de várias empresas.", care: "É só para testar: a NVIDIA não permite usar em um produto pronto.",
    facts: {
      limits: { text: "Mudam de modelo para modelo. O número da sua conta aparece no alto, à direita, em build.nvidia.com.", from: "https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317", on: "2026-12-28" },
      size: { text: null, from: "https://docs.api.nvidia.com/nim/reference/llm-apis", on: "2026-12-27" },
      training: { text: "A equipe da NVIDIA respondeu, em junho de 2025, que usa o conteúdo só para prestar o serviço, salvo aviso do próprio modelo. Não diz por quanto tempo guarda.", from: "https://forums.developer.nvidia.com/t/clarification-on-trial-api-use/334275", on: "2026-10-26" },
      use: { text: "Só para testar e montar protótipos. Em produção, pede licença paga.", from: "https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317", on: "2026-12-28" },
      signup: { text: null, from: "https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317", on: "2026-12-28" },
    } },
];
export const keyedAi = (id: string): KeyedAi | undefined => KEYED.find(k => k.id === id);

/** What the list of a service has and does not converse: voice, image, search, protection. */
const OTHER = /embed|whisper|tts|orpheus|guard|image|imagen|veo|lyria|audio|speech|transcri|rerank|reward|moderation|safety|pii|detect|clip|parse|ocr|live|robotics|computer-use|translate|retriev|decider|toolcall|vision|-vl\b|diffusion|code|aqa|bge|\be5-|vila|neva|vlm|video|cosmos|fuyu|paligemma|deplot|kosmos|sdxl|flux|stable-|riva|parakeet|voice|magpie|\besm|fold|molmim|genmol|boltz|evo2|sana|trellis|bevformer|gliner|calibration/i;
export type Model = Readonly<{ id: string; /** In tokens. */ size: number | null; free: boolean | null; /** Only of this computer: it can think aloud, and is asked not to. */ thinks?: boolean; /** It reads pictures, or not. Only when the service or the program said it. */ sees?: boolean }>;
/** What the list of a service says of pictures, in the ways that they use to say it. Undefined: it says nothing, as the three of today. */
function saysOf(m: any): boolean | undefined {
  const takes = [m.input_modalities, m.architecture?.input_modalities, m.modalities?.input].find(Array.isArray) as unknown[] | undefined;
  return takes ? takes.includes("image") : typeof m.capabilities?.vision === "boolean" ? m.capabilities.vision : undefined;
}
export const readsImages = (ai: KeyedAi, id: string, models: readonly Model[] = []): boolean => models.find(m => m.id === id)?.sees ?? ai.images.models.some(x => x.endsWith("*") ? id.startsWith(x.slice(0, -1)) : x === id);
/** The models to converse, from the list that the service gave. What is not free where that can be known comes marked. */
export function modelsOf(ai: KeyedAi, raw: unknown): readonly Model[] {
  const list = Array.isArray(raw) ? raw : [], seen = new Set<string>(), out: Model[] = [];
  for (const m of list.slice(0, 5000)) {
    const id = typeof m?.id === "string" ? m.id.replace(/^models\//, "") : "";
    if (!/^[\w./:@-]{2,120}$/.test(id) || seen.has(id) || OTHER.test(id)) continue;
    const free = !ai.free ? null : ai.free.ids.includes(id);
    const size = [m.context_length, m.context_window, m.max_context_length].find(n => Number.isSafeInteger(n) && n > 0) ?? null;
    const sees = saysOf(m); seen.add(id); out.push({ id, size, free, ...(sees === undefined ? {} : { sees }) });
  }
  const rank = (m: Model) => { const at = ai.recommended.indexOf(m.id); return at < 0 ? 99 : at; };
  return out.sort((a, b) => rank(a) - rank(b) || Number(b.free === true) - Number(a.free === true) || a.id.localeCompare(b.id)).slice(0, 200);
}
/** The first of our order that is there. Null when none is: then the person chooses. */
export const bestOf = (ai: KeyedAi, models: readonly Model[]): string | null => ai.recommended.find(id => models.some(m => m.id === id)) ?? null;
