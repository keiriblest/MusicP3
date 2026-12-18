// Cliente tipado de las acciones del servidor propio.
// POST /api/actions { action, args } -> { result } | { error }
import type { Actions } from "../../server/src/actions";
import type { z } from "zod";

type ActionClient<T> = {
  [K in keyof T]: T[K] extends { request: infer Req; response: infer Res }
    ? (
        args: Req extends z.ZodType ? z.infer<Req> : never,
      ) => Promise<Res extends z.ZodType ? z.infer<Res> : never>
    : never;
};

export type ApiResponse<T, K extends keyof T> = T[K] extends (
  ...args: never[]
) => Promise<infer R>
  ? R
  : never;

async function call(action: string, args: unknown): Promise<unknown> {
  const res = await fetch("/api/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args: args ?? {} }),
  });
  const data = (await res.json().catch(() => null)) as {
    result?: unknown;
    error?: string;
  } | null;
  if (res.status === 401) {
    // La sesión caducó: recargar lleva a la pantalla de contraseña.
    window.location.reload();
    throw new Error("Sesión caducada.");
  }
  if (!res.ok || !data || "error" in data) {
    throw new Error(data?.error ?? "Algo falló. Comprueba tu conexión.");
  }
  return data.result;
}

export const api = new Proxy(
  {},
  {
    get: (_target, prop: string) => (args: unknown) => call(prop, args),
  },
) as ActionClient<typeof Actions>;
