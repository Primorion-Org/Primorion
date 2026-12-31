/**
 * Files that hold credentials by nature. They never enter a copy of the project, a first commit nor a result, whatever its
 * .gitignore says, and the person is told which ones stayed out. By the name only: a password inside another file is not seen here.
 */
const TEMPLATE = /^\.env\.(?:[\w-]+\.)*(?:example|sample|template|dist)$/i;
/** Made to be read, with nothing filled in. And the public half of a key is not a secret. */
const SHOWN = /\.(?:example|sample|template|dist)(?:\.[a-z]{1,10})?$|\.pub$|(?:^|[-_.])(?:public|publica|pub)\.(?:pem|key)$/i;
const DATA = "(?:json|ya?ml|toml|ini|xml|properties|txt|csv)";
const NAMES = [
  /^\.env(\..+)?$/i, /\.env$/i, /\.(pfx|p12|pem|key|jks|keystore|ppk|kdbx?)$/i, /^id_(rsa|dsa|ecdsa|ed25519)(\..+)?$/i, /^[._](npmrc|pypirc|netrc)$/i,
  /^\.(git-credentials|htpasswd|pgpass|my\.cnf|vault-token|terraformrc)$/i, new RegExp(`^\\.?secrets?(?:[-_.][\\w-]{1,40})?\\.${DATA}$`, "i"), /^credentials?$/i, new RegExp(`^credentials?(?:[-_.][\\w-]{1,40})?\\.${DATA}$`, "i"),
  /^client[-_]secret[\w.-]*\.json$/i, /^service[-_]?account[\w.-]*\.json$/i, /firebase-adminsdk[\w-]*\.json$/i, /^appsettings\.(production|prod|staging|local|secrets?)\.json$/i, /^local\.settings\.json$/i,
  /^wp-config\.php$/i, /\.tfstate(\.backup)?$/i, /\.tfvars(\.json)?$/i,
  // What tools keep their own sign-in in: the shell, Cloudflare, Flask, Android, Sentry, cloud storage, VPN, FTP, and a browser that is signed in.
  /^\.(envrc|dev\.vars|flaskenv|sentryclirc|dockercfg|s3cfg|boto)$/i, /^(keystore|key|signing|local)\.properties$/i, /^(auth|token|tokens|key|keys|apikeys?)\.json$/i, /^kubeconfig(\..+)?$/i, /^rclone\.conf$/i, /\.ovpn$/i, /^sftp(-config)?\.json$/i,
  /^\.?mcp\.json$/i, /^settings\.local\.json$/i, /^storage-?state[\w.-]*\.json$/i, /^cookies?\.(txt|json)$/i, /^(wallet|carteira)\.dat$/i,
  /^(senhas?|passwords?|creds?|oauth2?)\.(txt|json|ya?ml|csv|md)$/i, /^connectionstrings\.config$/i, /^filezilla\.xml$/i, /^htpasswd$/i, /^\.claude\.json$/i, /^claude_desktop_config\.json$/i,
  // The settings of production, where its passwords usually are. The common file and the one of development stay: the project does not run without them.
  /^application-(production|prod|staging|local|secrets?)\.(properties|ya?ml)$/i,
];
/**
 * Copies of data. They are not passwords, but usually hold what belongs to other people (customers, users), and would go to the company of the AI.
 * A database in a file and a dump always stay out. A `.sql` or a `.csv` only by the name of a copy of data: `migrations/001.sql` and a small table
 * of the project are code, and the AI has to see and change them.
 */
const COPY = "(?:dump|backup|bkp|bak|export(?:ado|acao)?|restore|prod|producao|clientes?|customers?|usuarios?|users?|leads?|contatos?|contacts?|cadastros?|pacientes?|funcionarios?|employees?|dados|database)";
const DATA_FILES = [/\.(sqlite3?|db3?|mdb|accdb|dump|bak|rdb)$/i, /\.sql\.(gz|zip|bz2|xz)$/i, new RegExp(`(?:^|[-_.])${COPY}(?:[-_.][\\w-]{0,40})?\\.(?:sql|csv|tsv|xlsx?)$`, "i")];
/** Kept apart so that the screen can say what it is: data, and not a password. */
export const isDataFile = (file: string) => DATA_FILES.some(n => n.test(base(file)));
/** Known only by the folder where they are. */
const PLACES = /(?:^|\/)(?:\.aws\/(?:credentials|config)|\.docker\/config\.json|\.kube\/config|\.ssh\/(?!.*\.pub$)[^/]+|playwright\/\.auth\/[^/]+|\.auth\/[^/]+\.json|\.vscode\/sftp\.json|\.cursor\/mcp\.json|\.claude\/settings\.local\.json|\.composer\/auth\.json)$/i;
const base = (file: string) => file.split("/").at(-1)!;
export const isTemplate = (file: string) => TEMPLATE.test(base(file));
export const isSecretFile = (file: string) => !SHOWN.test(base(file)) && (NAMES.some(n => n.test(base(file))) || PLACES.test(file) || isDataFile(file));
/** For the person: a few names and how many more. */
export const someOf = (files: readonly string[], many = 8) => `${files.slice(0, many).join(", ")}${files.length > many ? ` e mais ${files.length - many}` : ""}`;
/** Settings that a project needs to run, and where a password may be in the middle. In a conversation the AI reads them with the values hidden. */
export const isSettings = (file: string) => /^(?:appsettings(?:\.[\w-]+)?\.json|(?:web|app|nuget)\.config|application(?:-[\w-]+)?\.(?:properties|ya?ml)|gradle\.properties|(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml|docker-compose[\w.-]*\.ya?ml|(?:database|config|settings|secrets?)\.(?:json|ya?ml|toml|ini|py|php|js|ts)|settings\.xml)$/i.test(base(file));
