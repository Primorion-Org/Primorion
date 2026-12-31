import assert from "node:assert/strict";
import { test } from "node:test";
import { isDataFile, isSecretFile } from "./secret-files.ts";
import { containsSecret, redactSecrets } from "./secrets.ts";

test("what tools keep their sign-in in stays out of the copy, by its name (security 4)", () => {
  for (const file of [".envrc", ".dev.vars", "api/.flaskenv", "android/keystore.properties", "android/key.properties", ".sentryclirc", "auth.json", "token.json", "key.json", "kubeconfig", ".dockercfg", "rclone.conf", ".s3cfg", ".boto", "vpn/cliente.ovpn", "sftp-config.json", ".vscode/sftp.json", ".mcp.json", ".cursor/mcp.json", ".claude/settings.local.json", "e2e/storageState.json", "playwright/.auth/user.json", "cookies.txt", "wallet.dat", "senhas.txt", "passwords.txt", "cred.json", "application-prod.yml", "src/main/resources/application-production.properties", ".composer/auth.json", ".claude.json"]) assert.ok(isSecretFile(file), file);
  // What a project needs to run, and code: they stay.
  for (const file of ["appsettings.json", "appsettings.Development.json", "src/main/resources/application.properties", "application-dev.yml", "config/database.yml", "gradle.properties", "docker-compose.yml", "package.json", "src/auth.ts", "tokens.css", "src/key.ts", "keys.example.json", "mcp.md"]) assert.ok(!isSecretFile(file), file);
});
test("copies of data stay out: a database in a file, a dump, and a table with the name of a copy; the SQL and the CSV of the project stay", () => {
  for (const file of ["dump.sql", "backup.sql", "db/backup_2026-12-01.sql", "prod.sql", "loja.sqlite", "dados.sqlite3", "users.db", "banco.sql.gz", "clientes.csv", "export-usuarios.csv", "leads.xlsx", "base.bak", "dump.rdb"]) { assert.ok(isDataFile(file), file); assert.ok(isSecretFile(file), file); }
  for (const file of ["migrations/001_init.sql", "db/schema.sql", "sql/criar_tabelas.sql", "seeds/cidades.csv", "fixtures/produtos.csv", "precos.csv", "src/database.ts", "docs/backup.md", "users.ts"]) assert.ok(!isDataFile(file), file);
});
test("keys of the services that people here use are seen in a text, and ordinary text is left alone", () => {
  // In two pieces, so that no real shape is written in the repository: GitHub refuses the whole version because of it.
  const keys = { mercadopago: "APP_" + "USR-1234567890123456-010101-0123456789abcdef0123456789abcdef-123456789", mercadopagoPublic: "TE" + "ST-0a1b2c3d-1111-2222-3333-0123456789ab", asaas: "$aa" + "ct_YTU5YTE0M2M2N2I4MTliNzk0YTI5N2U5MzdjNWZmNDQ6OjAwMDAwMDAwMDAwMDAwNDY", xai: "xa" + "i-FAKEfake1234567890abcdefFAKEfake1234", digitalocean: `dop${"_v1_"}${"0123456789abcdef".repeat(4)}`, linear: "lin_" + "api_0123456789abcdefghijABCDEFGHIJ0123456789", figma: "fi" + "gd_0123456789abcdefghij-ABCDEFGHIJ0123456789ab",
    heroku: "HR" + "KU-01234567-89ab-cdef-0123-456789abcdef", atlassian: "ATA" + "TT3xFfGF0aBcDeFgHiJkLmNoPqRsTuVwXyZ012345", twilio: "S" + "K0123456789abcdef0123456789abcdef", vercel: "vercel_" + "blob_rw_ABCDEFGH12345678_abcdefghijklmnopqrstuvwxyz",
    slack: "https://hooks.slack" + ".com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX", discord: "https://discord" + ".com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ab" };
  for (const [name, key] of Object.entries(keys)) { assert.ok(containsSecret(`a chave é ${key} e pronto`), name); assert.doesNotMatch(redactSecrets(`x ${key} y`), new RegExp(key.slice(-12).replace(/[$]/g, "\\$"))); }
  assert.match(redactSecrets("DefaultEndpointsProtocol=https;AccountName=conta;Account" + "Key=abcdEFGH1234abcdEFGH1234abcdEFGH1234abcdEFGH1234ab==;"), /AccountName=conta;AccountKey=\[REDIGIDO\]/);
  assert.equal(redactSecrets("Authorization: Ba" + "sic ZG9ubzpTZWdyZWRvMTIz"), "Authorization: Basic [REDIGIDO]"); assert.equal(redactSecrets("Cookie: session=abcdef0123456789abcdef0123456789"), "Cookie: session=[REDIGIDO]");
  for (const plain of ["O teste TEST-123 passou.", "Use o SKU 0123 do produto.", "Abra https://discord.com/channels/1/2 para falar.", "A conta APP_USR ainda não existe.", "cookie: aceito=sim", "Autorização básica é simples.", "xai-ajuda"]) { assert.equal(redactSecrets(plain), plain, plain); assert.equal(containsSecret(plain), false, plain); }
});
