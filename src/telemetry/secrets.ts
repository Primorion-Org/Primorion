/**
 * Best-effort detection of well-known credential shapes. Not a guarantee.
 *
 * These run over text of others: a file that arrived, the output of a test, a README. Every expression here takes time in
 * proportion to the size of the text: each repetition has a limit, or begins only where a word begins. The test measures 3 MB.
 */
const SHAPES = [
  /gh[pousr]_[A-Za-z0-9]{20,255}/g, /github_pat_[A-Za-z0-9_]{20,255}/g, /\bsk-[A-Za-z0-9_-]{20,255}/g, /\b(?:AKIA|ASIA)[0-9A-Z]{16}/g,
  /xox[abprs]-[A-Za-z0-9-]{10,255}/g, /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{10,4000}\.eyJ[A-Za-z0-9_-]{10,8000}\.[A-Za-z0-9_-]{1,2000}/g,
  /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY-----|$)/g,
  // Google, Groq, NVIDIA, Stripe, Neon, Supabase, Notion, GitLab, npm, Hugging Face, SendGrid, Telegram and the secret half of AWS.
  /\bAIza[A-Za-z0-9_-]{35}/g, /\bAQ\.[A-Za-z0-9_-]{20,255}/g, /\bgsk_[A-Za-z0-9]{20,255}/g, /\bnvapi-[A-Za-z0-9_-]{20,255}/g, /\b[sr]k_live_[A-Za-z0-9]{16,255}/g, /\bwhsec_[A-Za-z0-9]{24,255}/g, /\bnapi_[a-z0-9]{30,255}/g, /\bnpg_[A-Za-z0-9]{12,255}/g, /\bsbp_[a-f0-9]{40}/g, /\bsb_secret_[A-Za-z0-9_-]{20,255}/g,
  /\bntn_[A-Za-z0-9]{30,255}/g, /\bsecret_[A-Za-z0-9]{43}\b/g, /\bglpat-[A-Za-z0-9_-]{20,255}/g, /\bnpm_[A-Za-z0-9]{36}\b/g, /\bhf_[A-Za-z0-9]{30,255}/g, /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/g,
  // Mercado Pago, Asaas, xAI, DigitalOcean, Linear, Figma, Heroku, Atlassian, Twilio and Vercel.
  /\b(?:APP_USR|TEST)-\d{8,20}-\d{6}-[a-f0-9]{32}-\d{1,15}/g, /\b(?:APP_USR|TEST)-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\b/g, /\$aact_[A-Za-z0-9_=:-]{20,400}/g, /\bxai-[A-Za-z0-9]{20,255}/g, /\bdo[pors]_v1_[a-f0-9]{64}/g,
  /\blin_api_[A-Za-z0-9]{30,255}/g, /\bfig[dou]_[A-Za-z0-9_-]{30,255}/g, /\bHRKU-[A-Za-z0-9_-]{30,255}/g, /\bATATT3[A-Za-z0-9_=-]{20,600}/g, /\bSK[0-9a-f]{32}\b/g, /\bvercel_blob_rw_[A-Za-z0-9_]{20,255}/g,
  // An address that is itself the key: who has it can post in the name of the person.
  /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9/_-]{20,255}/g, /https:\/\/(?:\w{1,10}\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,25}\/[A-Za-z0-9_-]{20,255}/g,
  /(?<=\bAccountKey=)[A-Za-z0-9+/]{40,200}={0,2}/g, /(?<=\bSharedAccessKey=)[A-Za-z0-9+/]{20,200}={0,2}/g, /(?<=\bauthorization["']?\s{0,4}[:=]\s{0,4}["']?basic[ \t]{1,4})[A-Za-z0-9+/]{8,4000}={0,2}/gi,
  /(?<=\b(?:set-)?cookie["']?\s{0,4}[:=]\s{0,4}["']?[\w.-]{0,40}(?:session|sess|sid|auth|token)[\w.-]{0,40}=)[^\s;"']{12,4000}/gi,
  // The key of a connection of the Primorion itself.
  /\bpmcp_[0-9a-f]{10}_[A-Za-z0-9_-]{20,80}/g,
  /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g, /(?<=aws_secret_access_key["']?\s{0,10}[:=]\s{0,10}["']?)[A-Za-z0-9/+]{40}/gi,
];
/** What stands in the place of a value in an example, and is nobody's password. */
export const PLACEHOLDER = /^(?:<.*>|\$.*|%.*%|\{.*|\[.*|x{3,}|\*{3,}|\.{3}|.*(?:your|seu|sua|change|troque|preencha|example|exemplo|placeholder|redigido).*|(?:my|minha?)?[_-]?(?:password|passwd|pass|pwd|senha|secret|segredo|user|usuario|username|postgres|root|admin|test|teste|token))$/i;
/** An address that carries its password: `postgresql://owner:password@place`. */
const ADDRESS = /(:\/\/[^\s:/@"'<>`]{0,100}:)([^\s/@"'<>`]{1,200})(?=@([^\s/:"'<>`?]{0,200}))/g;
const HERE = /^(?:localhost|127\.0\.0\.1|\[?::1\]?|host|servidor|db|database|postgres|mongo|redis|mysql|.*\.?(?:example|exemplo)(?:\..*)?)$/i;
const inAddress = (password: string, place: string) => !PLACEHOLDER.test(password) && !HERE.test(place);

const ASSIGNMENT = /(\b(?:password|passwd|pwd|senha|secret|token|api[_-]?key)\s{0,20}[:=]\s{0,20}["']?)([^\s"';,<>{}$]{6,4000})/gi;
/** `DB_PASSWORD=…`, as in an .env, and `"password": "…"`, as in a JSON file. */
const VARIABLE = /(\b[A-Z0-9_]{0,40}(?:PASSWORD|PASSWD|SENHA|SECRET|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]{0,40}[ \t]{0,10}[:=][ \t]{0,10}["']?)([^\s"';,<>{}$]{6,4000})/g;
const FIELD = /(["'][\w.-]{0,40}(?:password|passwd|pwd|senha|secret|token|api_?key|access_?key)[\w.-]{0,40}["']\s{0,20}:\s{0,20}["'])([^\s"'<>{}$]{6,4000})/gi;
const BEARER = /(\bbearer[ \t]{1,4})([A-Za-z0-9._~+/=-]{16,4000})/gi;
/** Letters and numbers together, as a password has and a word of a sentence or a name of the code does not. */
const real = (value: string) => /\d/.test(value) && /[A-Za-z]/.test(value) && !/[().[\]]/.test(value.slice(0, 200)) && !PLACEHOLDER.test(value.slice(0, 200));

const MARK = "[REDIGIDO]";
const shapes = (text: string) => SHAPES.reduce((out, shape) => out.replace(shape, MARK), text).replace(ADDRESS, (all, before: string, password: string, place: string) => inAddress(password, place) ? before + MARK : all);
const named = (text: string) => [VARIABLE, FIELD].reduce((out, rule) => out.replace(rule, (all, before: string, value: string) => real(value) ? before + MARK : all), text);

export function redactSecrets(text: string): string {
  return named(shapes(text)).replace(BEARER, `$1${MARK}`).replace(ASSIGNMENT, (all, before: string, value: string) => value.length >= 8 || real(value) ? before + MARK : all);
}
/** Every unambiguous credential in the text, so a new one is noticed even where another already was. */
export const secretsIn = (text: string): string[] => [...SHAPES.flatMap(shape => text.match(shape) ?? []), ...[...text.matchAll(ADDRESS)].filter(m => inAddress(m[2]!, m[3]!)).map(m => m[2]!)];
/** Without credentials, leaving ordinary text alone: what goes to a file that the person keeps or sends. */
export const hideSecrets = (text: string): string => named(shapes(text)).replace(ASSIGNMENT, (all, before: string, value: string) => real(value) ? before + MARK : all);
/** Unambiguous credential shapes only, so ordinary prose about tokens is accepted. */
export function containsSecret(text: string): boolean { return SHAPES.some(shape => text.search(shape) >= 0) || [...text.matchAll(ADDRESS)].some(m => inAddress(m[2]!, m[3]!)); }
/** Also a password written in words, as in “senha: …”. For the short texts of the person, that go to the AIs and to the backup. */
export const tellsSecret = (text: string): boolean => hideSecrets(text) !== text;
