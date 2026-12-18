// MusicP3 como app instalable: icono pequeño en la pantalla de inicio
// que abre el reproductor a pantalla completa, sin barra del navegador.
//
// - El manifiesto (public/manifest.webmanifest) y los iconos son
//   archivos estáticos enlazados desde index.html.
// - El service worker (public/sw.js) guarda la cáscara de la app para
//   que abra sin conexión; la música descargada vive en IndexedDB
//   (offline.ts), como en la versión original.
// - En Chrome/Android se captura el aviso de instalación para poder
//   ofrecerlo; en iPhone se instala desde Safari → Compartir →
//   «Añadir a pantalla de inicio».

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredInstall: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

export function onInstallAvailabilityChange(listener: () => void): () => void {
  installListeners.add(listener);
  return () => installListeners.delete(listener);
}

export function isStandaloneApp(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    nav.standalone === true
  );
}

export function canPromptInstall(): boolean {
  return deferredInstall !== null;
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredInstall) return false;
  const event = deferredInstall;
  deferredInstall = null;
  await event.prompt();
  const choice = await event.userChoice.catch(() => null);
  return choice?.outcome === "accepted";
}

let started = false;

export function setupInstallableApp(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        /* sin service worker la app sigue funcionando con conexión */
      });
    });
  }
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstall = event as BeforeInstallPromptEvent;
    installListeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    installListeners.forEach((fn) => fn());
  });
}
