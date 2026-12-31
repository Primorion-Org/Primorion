import assert from "node:assert/strict";
import { test } from "node:test";
import { isSecretFile } from "./secret-files.ts";
import { containsSecret, hideSecrets, redactSecrets, secretsIn, tellsSecret } from "./secrets.ts";

// Put together here, so that no real shape is written in the repository.
const long = (start: string, n: number) => start + "a1B2c3D4e5".repeat(Math.ceil(n / 10)).slice(0, n), hex = (start: string, n: number) => start + "a1b2c3d4e5".repeat(10).slice(0, n);
const KEYS = {
  aws: `AKIA${"A".repeat(16)}`, "aws, the secret half": `aws_secret_access_key = ${long("", 40)}`, postgres: "postgresql:" + "//dono:S3nhaForte99@ep-x.neon.tech/db", mongo: "mongodb+srv:" + "//u:S3nhaForte99@c.mongodb.net", google: long("AIza", 35), stripe: long("sk_live_", 24),
  neon: hex("napi_", 40), supabase: hex("sbp_", 40), notion: long("ntn_", 40), gitlab: long("glpat-", 20), telegram: long("123456789:AA", 33), npm: long("npm_", 36), "hugging face": long("hf_", 34), github: long("ghp_", 36), jwt: `${long("eyJ", 20)}.${long("eyJ", 20)}.${long("", 20)}`,
};
test("the credentials that people use are found, hidden and held back from a result", () => {
  for (const [name, key] of Object.entries(KEYS)) {
    for (const text of [key, `antes ${key} depois`, JSON.stringify({ x: key })]) {
      assert.ok(containsSecret(text), name); assert.equal(secretsIn(text).length, 1, name);
      for (const hidden of [redactSecrets(text), hideSecrets(text)]) { assert.match(hidden, /\[REDIGIDO\]/, name); assert.ok(!containsSecret(hidden), `${name}: hidden once is enough`); }
    }
  }
});
test("a password with its name is hidden in every way of writing it", () => {
  for (const text of ["password=S3nhaForte99", "DB_PASSWORD=S3nhaForte99", '"password": "S3nhaForte99"', "senha: abc123", "Senha: S3nhaForte99", "MEU_TOKEN: 'S3nhaForte99'", `Authorization: Bearer ${"m".repeat(40)}`]) assert.ok(!/S3nha|abc123|mmmm/.test(redactSecrets(text)), text);
  for (const text of ["Banco com senha: S3nhaForte99", "DB_PASSWORD=S3nhaForte99"]) { assert.ok(tellsSecret(text)); assert.ok(!hideSecrets(text).includes("S3nha")); }
});
test("ordinary text, code and examples stay as they are", () => {
  for (const text of ["Tokens: 1.000.000. Tempo: 60 min.", "A senha é pedida ao entrar.", "password: string", '"password": "Senha obrigatória"', "const t = { token: null }", "DB_PASSWORD=", "DB_PASSWORD=${SENHA}", "DB_PASSWORD=<sua senha>", "postgres://usuario:senha@localhost:5432/app", "postgres://user:password@db/app", "http://127.0.0.1:4320/", "https://site.com/a:b@c"]) {
    assert.equal(redactSecrets(text), text); assert.equal(hideSecrets(text), text); assert.ok(!containsSecret(text), text); assert.ok(!tellsSecret(text), text);
  }
});
test("3 MB of anything, also made to be slow, take less than two seconds each", () => {
  const size = 3 * 1024 * 1024, fill = (part: string) => part.repeat(Math.ceil(size / part.length)).slice(0, size);
  for (const part of ["eyJ", "eyJaaaaaaaaaaaa.", "eyJaaaaaaaaaaaa.eyJbbbbbbbbbbbb ", "a", "A", "0", " ", "password ", "password=", "PASSWORD", "PASSWORD_", "TOKEN_TOKEN=", "senha:  ", "://", "://a:", "://:://", "a:b@", "bearer ", "bearer aaaaaaaa", "\"token", "-----BEGIN ", "-----BEGIN PRIVATE KEY-----", "-----END ", "ghp_", "sk-", "SG.", "aws_secret_access_key ", "aws_secret_access_key", "123456789:", "\"password\": \"", "api_key=\n", "=\t"]) {
    const text = fill(part);
    for (const [name, work] of Object.entries({ redactSecrets, hideSecrets, containsSecret, secretsIn })) { const from = performance.now(); work(text); const took = performance.now() - from; assert.ok(took < 2000, `${name}, ${JSON.stringify(part)}: ${Math.round(took)} ms`); }
  }
});
test("files of credentials are known by name; examples, public keys and code are not", () => {
  for (const file of [".env", "api/.env.production", ".env.local", "prod.env", ".npmrc", "a/.pypirc", "_netrc", "certificado.pfx", "servidor.pem", "privada.key", "loja.jks", "secrets.json", "config/secrets.prod.yml", "credentials.json", "credentials", "appsettings.Production.json", ".git-credentials", "service-account.json", "firebase-adminsdk.json", "x-firebase-adminsdk-1a.json", "client_secret_123.json", "id_rsa", "app/id_rsa.bak", "infra/terraform.tfstate", "prod.tfvars", ".aws/credentials", "casa/.ssh/config", "wp-config.php", "local.settings.json"]) assert.ok(isSecretFile(file), file);
  for (const file of [".env.example", "api/.env.prod.sample", "secrets.example.json", "credentials.sample.yml", "id_rsa.pub", "programa/chave-publica.pem", "public.key", "appsettings.json", "appsettings.Development.json", "src/secrets.ts", "secret-files.ts", "credentials.tsx", "package.json", "src/env.ts", "docs/credenciais.md", "tokens.css", ".ssh/id_x.pub"]) assert.ok(!isSecretFile(file), file);
});
