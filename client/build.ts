// Compila el cliente a client/dist con Bun + Tailwind CSS v4.
import tailwind from "bun-plugin-tailwind";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const clientDir = import.meta.dir;
const dist = join(clientDir, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const result = await Bun.build({
  entrypoints: [join(clientDir, "src", "main.tsx")],
  outdir: dist,
  target: "browser",
  minify: true,
  naming: "[name]-[hash].[ext]",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

let js = "";
let css = "";
for (const output of result.outputs) {
  const name = output.path.split("/").pop() ?? "";
  if (name.endsWith(".js")) js = name;
  if (name.endsWith(".css")) css = name;
}
if (!js) {
  console.error("La compilación no produjo JS.");
  process.exit(1);
}

// Archivos estáticos: manifiesto, service worker e iconos.
cpSync(join(clientDir, "public"), dist, { recursive: true });

const assets = [
  css ? `<link rel="stylesheet" href="/${css}" />` : "",
  `<script src="/${js}" type="module"></script>`,
]
  .filter(Boolean)
  .join("\n    ");

const html = readFileSync(join(clientDir, "index.html"), "utf8").replace(
  "%ASSETS%",
  assets,
);
writeFileSync(join(dist, "index.html"), html);
console.log(`Cliente compilado en client/dist (${js}${css ? `, ${css}` : ""})`);
