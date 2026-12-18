// Todo lo que vive en el propio iPhone (IndexedDB) para que la app abra
// y suene sin conexión:
// - tracks: el audio. kind "download" lo eligió el usuario y nunca se
//   borra solo; kind "cache" es lo último reproducido (25 más recientes).
// - meta: una copia de la biblioteca (canciones, listas, conexión) para
//   poder verla sin red, aunque el servidor no responda.
// - artwork: las portadas, para que la biblioteca guardada se vea igual.
// - lyrics: las letras ya buscadas, para cantar sin conexión.
// - photos: las fotos de artista ya cargadas.
export interface OfflineEntry {
  id: number;
  kind: "download" | "cache";
  blob: Blob;
  size: number;
  at: number;
}

export interface ArtworkEntry {
  id: number;
  blob: Blob;
  size: number;
  at: number;
  // URL de la que salió: si la portada cambia en el servidor, se renueva.
  sourceUrl: string;
}

export interface LyricsEntry {
  id: number;
  synced: string | null;
  plain: string | null;
  found: boolean;
  at: number;
}

export interface PhotoEntry {
  name: string;
  blob: Blob;
  size: number;
  at: number;
  sourceUrl: string;
}

const DB_NAME = "musicp3-offline";
const DB_VERSION = 2;
const CACHE_LIMIT = 25;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tracks")) {
        db.createObjectStore("tracks", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("artwork")) {
        db.createObjectStore("artwork", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("lyrics")) {
        db.createObjectStore("lyrics", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("photos")) {
        db.createObjectStore("photos", { keyPath: "name" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = run(db.transaction(store, mode).objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

// Pide a iOS que no limpie este almacenamiento cuando falte espacio.
// Es un "por favor": el sistema decide, pero ayuda a conservar descargas.
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    /* sin permiso: se sigue como hasta ahora */
  }
}

// ---- audio ----
export async function offlineGet(id: number): Promise<OfflineEntry | null> {
  try {
    const entry = await tx<OfflineEntry | undefined>("tracks", "readonly", (s) =>
      s.get(id),
    );
    return entry ?? null;
  } catch {
    return null;
  }
}

export async function offlineList(): Promise<OfflineEntry[]> {
  try {
    return await tx<OfflineEntry[]>("tracks", "readonly", (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function offlinePut(entry: OfflineEntry): Promise<void> {
  const existing = await offlineGet(entry.id);
  // Una descarga explícita nunca degrada a caché temporal.
  if (existing?.kind === "download" && entry.kind === "cache") return;
  await tx("tracks", "readwrite", (s) => s.put(entry));
  if (entry.kind === "cache") {
    const all = await offlineList();
    const caches = all
      .filter((e) => e.kind === "cache")
      .sort((a, b) => b.at - a.at);
    for (const old of caches.slice(CACHE_LIMIT)) {
      await offlineDelete(old.id);
    }
  }
}

export async function offlineDelete(id: number): Promise<void> {
  try {
    await tx("tracks", "readwrite", (s) => s.delete(id));
  } catch {
    /* nada que borrar */
  }
}

export async function offlineClearCache(): Promise<void> {
  const all = await offlineList();
  for (const e of all.filter((x) => x.kind === "cache")) {
    await offlineDelete(e.id);
  }
}

// ---- copia de la biblioteca ----
export async function saveLibrarySnapshot(state: unknown): Promise<void> {
  try {
    await tx("meta", "readwrite", (s) =>
      s.put({ key: "library", state, at: Date.now() }),
    );
  } catch {
    /* sin espacio o sin IndexedDB: la app sigue funcionando con red */
  }
}

export async function loadLibrarySnapshot<T>(): Promise<{
  state: T;
  at: number;
} | null> {
  try {
    const row = await tx<{ key: string; state: T; at: number } | undefined>(
      "meta",
      "readonly",
      (s) => s.get("library"),
    );
    return row ? { state: row.state, at: row.at } : null;
  } catch {
    return null;
  }
}

// ---- portadas ----
export async function artworkPut(entry: ArtworkEntry): Promise<void> {
  try {
    await tx("artwork", "readwrite", (s) => s.put(entry));
  } catch {
    /* la portada es un extra */
  }
}

export async function artworkList(): Promise<ArtworkEntry[]> {
  try {
    return await tx<ArtworkEntry[]>("artwork", "readonly", (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function artworkDelete(id: number): Promise<void> {
  try {
    await tx("artwork", "readwrite", (s) => s.delete(id));
  } catch {
    /* nada que borrar */
  }
}

// ---- letras ----
export async function lyricsPut(entry: LyricsEntry): Promise<void> {
  try {
    await tx("lyrics", "readwrite", (s) => s.put(entry));
  } catch {
    /* la letra es un extra */
  }
}

export async function lyricsGet(id: number): Promise<LyricsEntry | null> {
  try {
    const entry = await tx<LyricsEntry | undefined>("lyrics", "readonly", (s) =>
      s.get(id),
    );
    return entry ?? null;
  } catch {
    return null;
  }
}

export async function lyricsList(): Promise<LyricsEntry[]> {
  try {
    return await tx<LyricsEntry[]>("lyrics", "readonly", (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function lyricsDelete(id: number): Promise<void> {
  try {
    await tx("lyrics", "readwrite", (s) => s.delete(id));
  } catch {
    /* nada que borrar */
  }
}

// ---- fotos de artista ----
export async function photoPut(entry: PhotoEntry): Promise<void> {
  try {
    await tx("photos", "readwrite", (s) => s.put(entry));
  } catch {
    /* la foto es un extra */
  }
}

export async function photoList(): Promise<PhotoEntry[]> {
  try {
    return await tx<PhotoEntry[]>("photos", "readonly", (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function photoDelete(name: string): Promise<void> {
  try {
    await tx("photos", "readwrite", (s) => s.delete(name));
  } catch {
    /* nada que borrar */
  }
}
