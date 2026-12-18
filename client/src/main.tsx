import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { setupInstallableApp } from "./pwa";
import { failureNoticeText } from "./shim";
import "./theme.css";

setupInstallableApp();

// Aviso flotante cuando una mutación falla sin manejador propio.
function showFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const el = document.createElement("div");
  el.setAttribute("role", "alert");
  el.textContent = failureNoticeText(error, message);
  el.style.cssText =
    "position:fixed;left:1rem;right:1rem;bottom:calc(env(safe-area-inset-bottom,0px) + 6.5rem);z-index:90;margin:0 auto;max-width:32rem;border-radius:1rem;background:#b91c1c;color:#fff;padding:0.75rem 1rem;text-align:center;font:600 14px -apple-system,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)";
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 4500);
}

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      // Si la mutación ya muestra su error (onError propio), no duplicar.
      if (!mutation.options.onError) showFailure(error);
    },
  }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

// Puerta de contraseña: si la instancia tiene APP_PASSWORD, se pide
// antes de cargar la biblioteca. Sin conexión se deja pasar: la app
// abre con la biblioteca guardada en el iPhone y lo descargado suena.
function Gate() {
  const [state, setState] = useState<"checking" | "locked" | "open">("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/session")
      .then((res) => res.json())
      .then((data: { authRequired?: boolean; authenticated?: boolean }) => {
        if (cancelled) return;
        setState(data.authRequired && !data.authenticated ? "locked" : "open");
      })
      .catch(() => {
        if (!cancelled) setState("open");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(data?.error ?? "No se pudo entrar. Inténtalo otra vez.");
        return;
      }
      setState("open");
    } catch {
      setError("Sin conexión con tu servidor. Comprueba la red e inténtalo otra vez.");
    } finally {
      setSending(false);
    }
  }

  if (state === "checking") {
    return <div className="min-h-dvh bg-[var(--bg)]" aria-busy="true" />;
  }
  if (state === "open") return <App />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-5 text-[var(--text)]">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6 ring-1 ring-[var(--border)]/70"
      >
        <img
          src="/icons/icon-192.png"
          alt=""
          className="mx-auto h-20 w-20 rounded-[22px]"
        />
        <h1 className="display mt-4 text-center text-3xl font-extrabold">
          MusicP3<span className="text-[var(--accent)]">.</span>
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-[var(--dim)]">
          Tu reproductor, en tu servidor. Escribe la contraseña de acceso
          de esta instancia para entrar.
        </p>
        <label
          htmlFor="app-password"
          className="mb-1.5 mt-5 block text-sm font-bold text-[var(--dim)]"
        >
          Contraseña
        </label>
        <input
          id="app-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-base text-[var(--text)] outline-none ring-1 ring-[var(--border)] focus:ring-2 focus:ring-[var(--accent)]"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={sending || password.length === 0}
          className="mt-4 w-full rounded-full bg-[var(--accent)] px-5 py-3 text-base font-bold text-[var(--on-accent)] disabled:opacity-50"
        >
          {sending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing root element");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  </StrictMode>,
);
