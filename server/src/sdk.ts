// Mini-SDK propio de MusicP3.
//
// La app nació dentro de Muse, donde las acciones, la base de datos y
// el almacenamiento de archivos los daba la plataforma. Para que el
// proyecto sea autoalojado y de código abierto, esas tres piezas viven
// aquí y en `index.ts`, con la misma forma que usa `actions.ts`:
//   - defineAction({ description, request, response, handler })
//   - ctx.db()      -> Drizzle sobre SQLite (bun:sqlite)
//   - ctx.blobs     -> archivos en disco bajo DATA_DIR/blobs
//   - ctx.invalidateQueries() -> no-op: el cliente refresca al volver
//     de cada mutación, como hacía dentro de Muse.
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";

export { z };

export interface BlobStore {
  put(
    key: string,
    bytes: ArrayBuffer | Uint8Array,
    opts?: { contentType?: string },
  ): Promise<void>;
  getUrl(key: string): Promise<string>;
  delete(key: string): Promise<void>;
}

export interface Ctx {
  db<TSchema extends Record<string, unknown>>(): BunSQLiteDatabase<TSchema>;
  blobs: BlobStore;
  invalidateQueries(): void;
}

export interface ActionDef<Req extends z.ZodType, Res extends z.ZodType> {
  description: string;
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
}

export function defineAction<Req extends z.ZodType, Res extends z.ZodType>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}

export type ActionsModule = Record<string, ActionDef<z.ZodType, z.ZodType>>;
