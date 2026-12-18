// Servidor autoalojado de MusicP3 (Bun).
//
// Un solo proceso sirve todo:
//   - la web instalable (client/dist) como app PWA,
//   - POST /api/actions  -> las acciones de actions.ts (biblioteca,
//     sincronización con Telegram, letras, portadas, artistas…),
//   - GET  /blobs/<key>?sig=… -> audio y portadas guardados en disco,
//     con soporte de rangos para que Safari pueda adelantar canciones,
//   - POST /api/login    -> contraseña de acceso (APP_PASSWORD).
//
// Datos en DATA_DIR (por defecto ./data): musicp3.db (SQLite) y
// blobs/ (audio y portadas). En cualquier alojamiento hay que montar
// un volumen persistente ahí; si no, la biblioteca se pierde al
// redesplegar.
//
// Variables de entorno:
//   PORT                puerto (3000 por defecto; los alojamientos lo fijan)
//   DATA_DIR            carpeta de datos (./data)
//   APP_PASSWORD        contraseña para entrar; si falta, la instancia
//                       queda abierta (solo para probar en local)
//   TELEGRAM_BOT_TOKEN  opcional: conecta tu bot al arrancar sin pasar
//                       por la interfaz; si no, se conecta desde la app
//   SESSION_SECRET      opcional: firma de sesiones y enlaces de blobs;
//                       si falta se genera una y se guarda en DATA_DIR
import { Database } from "bun:sqlite";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "./sdk";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const clientDist = join(rootDir, "client", "dist");
const dataDir = resolve(process.env.DATA_DIR ?? join(rootDir, "data"));
const blobsDir = join(dataDir, "blobs");
const port = Number(process.env.PORT ?? 3000);
const appPassword = process.env.APP_PASSWORD ?? "";

mkdirSync(blobsDir, { recursive: true });

// ---------- secreto de firma ----------
function loadSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = join(dataDir, ".session-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
const secret = loadSecret();
const sign = (value: string) =>
  createHmac("sha256", secret).update(value).digest("hex");

// ---------- base de datos ----------
const sqlite = new Database(join(dataDir, "musicp3.db"), { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec(readFileSync(join(rootDir, "server", "migrations", "0001_init.sql"), "utf8"));
const db = drizzle(sqlite, { schema });

// ---------- blobs en disco ----------
function blobPath(key: string): string {
  // Las claves las genera el propio servidor (audio/track-12,
  // artwork/…), pero nunca se confía en una clave que venga de fuera.
  const clean = normalize(key).replace(/^(\.\.[/\\])+/, "");
  const path = join(blobsDir, clean);
  if (!path.startsWith(blobsDir)) throw new Error("Clave de archivo no válida.");
  return path;
}

function makeCtx(origin: string): Ctx {
  return {
    db: () => db as never,
    blobs: {
      async put(key, bytes, opts) {
        const path = blobPath(key);
        mkdirSync(dirname(path), { recursive: true });
        await Bun.write(path, bytes);
        if (opts?.contentType) {
          await Bun.write(`${path}.type`, opts.contentType);
        }
      },
      async getUrl(key) {
        // Enlace firmado: el <audio> y la lectura interna de la caché
        // no llevan la cookie de sesión. Quien tenga el enlace puede
        // escuchar esa canción, así que no lo compartas; el token del
        // bot nunca aparece en ninguna URL.
        return `${origin}/blobs/${key.split("/").map(encodeURIComponent).join("/")}?sig=${sign(`blob:${key}`)}`;
      },
      async delete(key) {
        const path = blobPath(key);
        await Bun.file(path).delete().catch(() => {});
        await Bun.file(`${path}.type`).delete().catch(() => {});
      },
    },
    invalidateQueries() {
      /* el cliente refresca tras cada mutación */
    },
  };
}

// ---------- sesión ----------
const COOKIE = "musicp3_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

function sessionCookieValue(): string {
  const exp = String(Date.now() + SESSION_MS);
  return `${exp}.${sign(`session:${exp}`)}`;
}

function isAuthenticated(req: Request): boolean {
  if (!appPassword) return true;
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match?.[1]) return false;
  const [exp, sig] = match[1].split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = sign(`session:${exp}`);
  return (
    sig.length === expected.length &&
    timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  );
}

function passwordMatches(candidate: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(appPassword);
  return a.length === b.length && timingSafeEqual(a, b);
}

function originOf(req: Request): string {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? url.host;
  return `${proto}://${host}`;
}

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...extra },
  });

// ---------- conexión automática del bot desde el entorno ----------
async function connectBotFromEnv(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  try {
    const ctx = makeCtx(`http://localhost:${port}`);
    const state = await Actions.getState.handler(ctx, {});
    if (!state.connected) {
      const me = await Actions.connectBot.handler(ctx, { token });
      console.log(`Bot de Telegram conectado desde el entorno: @${me.botUsername}`);
    }
  } catch (err) {
    console.error("No se pudo conectar el bot de TELEGRAM_BOT_TOKEN:", err);
  }
}

// ---------- archivos estáticos y blobs ----------
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

async function serveBlob(req: Request, key: string): Promise<Response> {
  const url = new URL(req.url);
  const sig = url.searchParams.get("sig") ?? "";
  const expected = sign(`blob:${key}`);
  const signed =
    sig.length === expected.length &&
    timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  if (!signed && !isAuthenticated(req)) return json({ error: "No autorizado." }, 401);

  const path = blobPath(key);
  const file = Bun.file(path);
  if (!(await file.exists())) return json({ error: "Archivo no encontrado." }, 404);
  const typeFile = Bun.file(`${path}.type`);
  const contentType = (await typeFile.exists())
    ? (await typeFile.text()).trim()
    : "application/octet-stream";
  const size = file.size;
  const headers: Record<string, string> = {
    "content-type": contentType,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=31536000, immutable",
  };
  const range = req.headers.get("range");
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      return new Response(null, {
        status: 416,
        headers: { "content-range": `bytes */${size}` },
      });
    }
    return new Response(file.slice(start, end + 1), {
      status: 206,
      headers: {
        ...headers,
        "content-range": `bytes ${start}-${end}/${size}`,
        "content-length": String(end - start + 1),
      },
    });
  }
  return new Response(file, {
    headers: { ...headers, "content-length": String(size) },
  });
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.slice(1);
  const path = join(clientDist, normalize(rel));
  if (path.startsWith(clientDist)) {
    const file = Bun.file(path);
    if (await file.exists()) {
      const ext = path.slice(path.lastIndexOf("."));
      const hashed = /-[a-z0-9]{8}\.(js|css|png)$/i.test(path);
      return new Response(file, {
        headers: {
          "content-type": MIME[ext] ?? "application/octet-stream",
          "cache-control": hashed
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        },
      });
    }
  }
  // SPA: cualquier ruta desconocida devuelve la app (el service worker
  // y el manifiesto viven en la raíz y sí existen como archivos).
  const index = Bun.file(join(clientDist, "index.html"));
  if (await index.exists()) {
    return new Response(index, {
      headers: { "content-type": MIME[".html"]!, "cache-control": "no-cache" },
    });
  }
  return new Response(
    "MusicP3: falta compilar el cliente. Ejecuta `bun run build` y vuelve a arrancar.",
    { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
  );
}

// ---------- servidor ----------
const server = Bun.serve({
  port,
  // Subir una canción en base64 puede pesar ~27 MB; las acciones de
  // portadas/artistas tardan por tandas de 40 s, sin cortarlas.
  maxRequestBodySize: 64 * 1024 * 1024,
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);
    const { pathname } = url;

    if (pathname === "/api/health") return json({ ok: true, app: "musicp3" });

    if (pathname === "/api/session") {
      return json({
        authRequired: Boolean(appPassword),
        authenticated: isAuthenticated(req),
      });
    }

    if (pathname === "/api/login" && req.method === "POST") {
      if (!appPassword) return json({ ok: true });
      const body = (await req.json().catch(() => null)) as {
        password?: string;
      } | null;
      if (!body?.password || !passwordMatches(body.password)) {
        return json({ error: "Contraseña incorrecta." }, 401);
      }
      const secure = originOf(req).startsWith("https://") ? "; Secure" : "";
      return json({ ok: true }, 200, {
        "set-cookie": `${COOKIE}=${sessionCookieValue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure}`,
      });
    }

    if (pathname === "/api/actions" && req.method === "POST") {
      if (!isAuthenticated(req)) return json({ error: "No autorizado." }, 401);
      const body = (await req.json().catch(() => null)) as {
        action?: string;
        args?: unknown;
      } | null;
      const def = body?.action ? Actions[body.action as keyof typeof Actions] : undefined;
      if (!def) return json({ error: "Acción desconocida." }, 400);
      try {
        const args = def.request.parse(body?.args ?? {});
        const result = await def.handler(makeCtx(originOf(req)), args as never);
        return json({ result: def.response.parse(result) });
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Algo falló en el servidor.";
        // Los errores de validación de zod traen JSON; no se enseñan tal cual.
        return json(
          { error: message.startsWith("[") ? "Datos no válidos." : message },
          400,
        );
      }
    }

    if (pathname.startsWith("/blobs/")) {
      const key = pathname
        .slice("/blobs/".length)
        .split("/")
        .map(decodeURIComponent)
        .join("/");
      return serveBlob(req, key);
    }

    return serveStatic(pathname);
  },
});

if (!appPassword) {
  console.warn(
    "AVISO: APP_PASSWORD no está definida; cualquiera con la dirección puede usar esta instancia. Defínela antes de exponerla a internet.",
  );
}
console.log(`MusicP3 escuchando en http://localhost:${server.port} (datos en ${dataDir})`);
void connectBotFromEnv();
