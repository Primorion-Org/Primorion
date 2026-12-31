import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDocuments } from "./document-check.ts";

const passes = (file: string) => !checkDocuments([{ path: file, before: null, after: Buffer.from("{}") }], [file]).length;
test("only documents: what a program follows is not one, even as text", () => {
  for (const file of [".mcp.json", ".cursor/mcp.json", ".gemini/settings.json", ".agents/hooks.json", "opencode.json", ".devcontainer.json", ".pre-commit-config.yaml", ".travis.yml", "cloudbuild.yaml", "buildspec.yml", "Taskfile.yml", "k8s/deploy.yaml", "requirements.txt", "api/requirements-dev.txt", "CMakeLists.txt", "manifest.json", "pubspec.yaml", ".gitattributes", "docs/.vitepress/dados.json", "docs/package.json", "docs/requirements.txt", "src/a.js"]) assert.ok(!passes(file), file);
  for (const file of ["README.md", "AGENTS.md", "notas.txt", "docs/api/exemplo.json", "documentação/dados.yml", "vault/quadro.canvas", "tabela.csv", "design/telas.json", ".gitignore", ".github/ajuda.md"]) assert.ok(passes(file), file);
});
