// Equivalentes propios de las utilidades que dentro de Muse daba la
// plataforma (@hatch/space-sdk/client). Misma forma, sin dependencias.
import type { CSSProperties } from "react";

/** Velo tras la barra de estado del iPhone, para que el contenido no
 *  se lea a través de la hora y la batería al hacer scroll. */
export function SafeAreaTopScrim({
  backgroundColor = "var(--bg)",
}: {
  backgroundColor?: string;
}) {
  const style: CSSProperties = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    height: "env(safe-area-inset-top, 0px)",
    backgroundColor,
    zIndex: 40,
    pointerEvents: "none",
  };
  return <div aria-hidden="true" style={style} />;
}

/** Lee un archivo elegido por el usuario como base64 para subirlo. */
export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { dataBase64: btoa(binary), mimeType: file.type || "application/octet-stream" };
}

// Aviso cuando una mutación falla sin manejador propio: la app registra
// el texto y main.tsx lo muestra como aviso flotante.
let failureText: ((error: unknown, message: string) => string) | null = null;
export function setFailureNoticeText(
  fn: (error: unknown, message: string) => string,
): void {
  failureText = fn;
}
export function failureNoticeText(error: unknown, message: string): string {
  return failureText ? failureText(error, message) : message;
}

/** Límites de los formularios, espejo de los esquemas del servidor
 *  (server/src/actions.ts). Dentro de Muse se generaban solos. */
export function actionFields<T>(): {
  connectBot: { token: { maxLength: number; required: boolean } };
  createPlaylist: { name: { maxLength: number; required: boolean } };
  updateTrackMeta: {
    title: { maxLength: number; required: boolean };
    artist: { maxLength: number };
    album: { maxLength: number };
    trackNumber: { type: string; min: number; max: number; step: number };
  };
} {
  void (null as T | null);
  return {
    connectBot: { token: { maxLength: 200, required: true } },
    createPlaylist: { name: { maxLength: 120, required: true } },
    updateTrackMeta: {
      title: { maxLength: 300, required: true },
      artist: { maxLength: 300 },
      album: { maxLength: 300 },
      trackNumber: { type: "number", min: 0, max: 999, step: 1 },
    },
  };
}
