import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const sourceDir = fileURLToPath(new URL(".", import.meta.url));
const dist = new URL("./dist/", import.meta.url);
const template = await readFile(new URL("./index.html", import.meta.url), "utf8");
const sourceScript = '<script type="module" src="./main.tsx"></script>';

if (!template.includes('name="harness-token" content="__HARNESS_TOKEN__"') || !template.includes(sourceScript)) {
  throw new Error("UI template must preserve the session token placeholder and TSX entrypoint.");
}

const html = template
  .replace("</head>", '  <link rel="stylesheet" href="/app.css" />\n  </head>')
  .replace(sourceScript, '<script type="module" src="/app.js"></script>');

if (!process.argv.includes("--html-only")) {
  const { build } = await import("esbuild");
  await mkdir(dist, { recursive: true });
  await build({
    absWorkingDir: sourceDir,
    entryPoints: ["main.tsx"],
    outfile: "dist/app.js",
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
    jsx: "automatic",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "info",
  });
}

for (const file of ["app.js", "app.css"]) {
  const asset = await stat(new URL(file, dist));
  if (!asset.isFile() || asset.size === 0) throw new Error(`Missing build asset: ${file}`);
}

await writeFile(new URL("index.html", dist), html, "utf8");
