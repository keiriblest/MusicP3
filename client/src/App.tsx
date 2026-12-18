import {
createContext,
useCallback,
useContext,
useEffect,
useLayoutEffect,
useMemo,
useRef,
useState,
type CSSProperties,
type FormEvent,
type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SafeAreaTopScrim,
  fileToBase64,
  setFailureNoticeText,
  actionFields,
} from "./shim";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
ArtistIcon,
ChartIcon,
CheckIcon,
ChevronDownIcon,
ChevronLeftIcon,
ClockIcon,
DiscIcon,
DotsIcon,
DownloadIcon,
EditIcon,
FlameIcon,
GearIcon,
HeartFilledIcon,
HeartIcon,
HomeIcon,
ImageIcon,
ListIcon,
LyricsIcon,
MusicIcon,
NextIcon,
PauseIcon,
PlayIcon,
PlusIcon,
PrevIcon,
QueueIcon,
RefreshIcon,
RepeatIcon,
SearchIcon,
SendIcon,
ShuffleIcon,
SparklesIcon,
TrashIcon,
UploadIcon,
WifiOffIcon,
XIcon,
} from "./icons";
import {
artworkDelete,
artworkList,
artworkPut,
loadLibrarySnapshot,
lyricsDelete,
lyricsGet,
lyricsList,
lyricsPut,
offlineClearCache,
offlineDelete,
offlineGet,
offlineList,
offlinePut,
photoDelete,
photoList,
photoPut,
requestPersistentStorage,
saveLibrarySnapshot,
} from "./offline";
import {
  canPromptInstall,
  isStandaloneApp,
  onInstallAvailabilityChange,
  promptInstall,
} from "./pwa";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Track = State["tracks"][number];
type ArtistProfile = State["artists"][number];
type Playlist = State["playlists"][number];
type Tab = "inicio" | "biblioteca" | "artistas" | "listas" | "ajustes";
type Repeat = "off" | "all" | "one";
type LibraryFilter = "todas" | "favoritas" | "descargadas" | "recientes";
type SmartListKey =
  | "mix"
  | "mas-escuchadas"
  | "sin-escuchar"
  | "anadidas"
  | "colaboraciones";
type ArtistFilter = "todos" | "principales" | "colaboraciones";

setFailureNoticeText(
  () => "Algo falló. Comprueba tu conexión y vuelve a intentarlo.",
);

// Color de los detalles sobre fondo negro: un solo acento para botones,
// progreso, enlaces y estados activos, elegible en Ajustes y guardado
// en este iPhone (funciona también sin conexión).
const ACCENT_STORAGE_KEY = "musicp3-accent-v1";
const ACCENT_PRESETS: { name: string; value: string }[] = [
  { name: "Mandarina", value: "#ff6a3d" },
  { name: "Lima", value: "#cdea5a" },
  { name: "Ámbar", value: "#ffc24b" },
  { name: "Rosa", value: "#ff5c8a" },
  { name: "Rojo", value: "#fa2d48" },
  { name: "Violeta", value: "#a06bff" },
  { name: "Azul", value: "#3d9bff" },
  { name: "Turquesa", value: "#2dd4bf" },
];
const DEFAULT_ACCENT = ACCENT_PRESETS[0]?.value ?? "#ff6a3d";

function isHexColor(value: string | null): value is string {
  return value !== null && /^#[0-9a-f]{6}$/i.test(value);
}

function loadAccent(): string {
  try {
    const saved = localStorage.getItem(ACCENT_STORAGE_KEY);
    return isHexColor(saved) ? saved.toLowerCase() : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

// Texto legible sobre el color elegido: el que más contraste dé.
function onAccentFor(hex: string): string {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  const vsBlack = (luminance + 0.05) / 0.05;
  const vsWhite = 1.05 / (luminance + 0.05);
  return vsBlack >= vsWhite ? "#160a04" : "#ffffff";
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtBytes(bytes: number): string {
  if (bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function hueOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

// Todos los artistas acreditados en una canción, en orden: el
// principal primero y luego los de featuring/colaboración, vengan en
// el campo artista («Delaossa & Quevedo», «A feat. B») o en el título
// («Consume (feat. Goon Des Garcons)»). Así quien solo aparece como
// invitado también tiene su sitio en Artistas, con su foto y su ficha.
const ARTIST_SEPARATOR =
  /\s*(?:&|,|;|\bfeat\.?\b|\bfeaturing\b|\bft\.?\b|\bcon\b|\s+x\s+)\s*/i;

function cleanArtistPart(part: string): string {
  return part
    .replace(/\u0001/g, ", ")
    .replace(/^[\s()[\]{}"']+|[\s()[\]{}"']+$/g, "")
    .replace(/(?:…|\.\.\.)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitArtistCredit(credit: string): string[] {
  // «Tyler, The Creator» es un solo artista: la coma ante «The» no
  // separa a nadie (sin esto nacía un artista fantasma, «The Creator»).
  const protectedCredit = credit.replace(/,\s+(The\s)/gi, "\u0001$1");
  return protectedCredit
    .split(ARTIST_SEPARATOR)
    .map(cleanArtistPart)
    .filter(Boolean);
}

function creditedArtistNames(artist: string, title = ""): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    const key = normKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(name);
  };
  for (const name of splitArtistCredit(artist)) add(name);
  const titleFeat = title.match(
    /[([]\s*(?:feat\.?|featuring|ft\.?)\s+([^)\]]+)[)\]]/i,
  );
  if (titleFeat?.[1]) {
    for (const name of splitArtistCredit(titleFeat[1])) add(name);
  }
  return names;
}

// Artista principal de una colaboración: «Delaossa & Quevedo» -> «Delaossa».
// Los álbumes se agrupan por él para que las colaboraciones no fragmenten
// un mismo álbum en varias tarjetas.
function primaryArtistName(artist: string): string {
  return creditedArtistNames(artist)[0] ?? "";
}

function normKey(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Orden original del álbum: disco y número de pista; las canciones sin
// número conocido van al final, por título.
function albumOrder(
  a: Pick<Track, "discNumber" | "trackNumber" | "title">,
  b: Pick<Track, "discNumber" | "trackNumber" | "title">,
): number {
  const discA = a.discNumber || 1;
  const discB = b.discNumber || 1;
  if (discA !== discB) return discA - discB;
  const trackA = a.trackNumber || Number.MAX_SAFE_INTEGER;
  const trackB = b.trackNumber || Number.MAX_SAFE_INTEGER;
  if (trackA !== trackB) return trackA - trackB;
  return a.title.localeCompare(b.title, "es");
}

function parseLrc(lrc: string): { time: number; text: string }[] {
  const lines: { time: number; text: string }[] = [];
  for (const raw of lrc.split("\n")) {
    const m = raw.match(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/);
    const text = (m?.[3] ?? "").trim();
    if (m && text) {
      lines.push({ time: Number(m[1]) * 60 + Number(m[2]), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

// Portadas y fotos guardadas en el iPhone (object URLs de IndexedDB):
// se prefieren a las del servidor para que todo se vea sin conexión,
// pero solo si son la misma portada que la del servidor. Si el
// servidor ya tiene una portada nueva (p. ej. la incrustada en el
// archivo sustituyendo a la buscada), la copia local antigua no debe
// taparla: con red se muestra la del servidor mientras la local se
// renueva, y sin red se muestra la local que haya.
const LocalImagesContext = createContext<{
  artworkUrls: Map<number, string>;
  artworkSources: Map<number, string>;
  photoUrls: Map<string, string>;
  photoSources: Map<string, string>;
  online: boolean;
  cachePhoto: (name: string, url: string) => void;
}>({
  artworkUrls: new Map(),
  artworkSources: new Map(),
  photoUrls: new Map(),
  photoSources: new Map(),
  online: true,
  cachePhoto: () => {},
});

// URLs a probar para la foto de un artista, como con las portadas:
// la copia del iPhone solo manda si es la misma foto que la del
// servidor; si la foto cambió (una mejor o la subida a mano), con red
// se muestra la nueva mientras la local se renueva.
function artistPhotoCandidates(
  name: string,
  photoUrl: string | null,
  photoUrls: Map<string, string>,
  photoSources: Map<string, string>,
  online: boolean,
): string[] {
  const local = photoUrls.get(normKey(name)) ?? null;
  const localIsCurrent =
    local !== null && (!photoUrl || photoSources.get(normKey(name)) === photoUrl);
  const ordered =
    localIsCurrent || (local !== null && !online)
      ? [local, photoUrl]
      : [photoUrl, local];
  return [...new Set(ordered.filter((u): u is string => Boolean(u)))];
}

// URLs a probar para la portada de una canción, en orden: si la
// primera falla al cargar, se prueba la siguiente en vez de quedarse
// sin portada.
function artworkCandidates(
  track: Pick<Track, "id" | "artworkUrl">,
  artworkUrls: Map<number, string>,
  artworkSources: Map<number, string>,
  online: boolean,
): string[] {
  const local = artworkUrls.get(track.id) ?? null;
  const remote = track.artworkUrl;
  const localIsCurrent =
    local !== null && (!remote || artworkSources.get(track.id) === remote);
  const ordered =
    localIsCurrent || (local !== null && !online)
      ? [local, remote]
      : [remote, local];
  return [...new Set(ordered.filter((u): u is string => Boolean(u)))];
}

function useArtworkCandidates(
  track: Pick<Track, "id" | "artworkUrl">,
): string[] {
  const { artworkUrls, artworkSources, online } = useContext(LocalImagesContext);
  return artworkCandidates(track, artworkUrls, artworkSources, online);
}

function useArtworkSrc(
  track: Pick<Track, "id" | "artworkUrl">,
): string | null {
  return useArtworkCandidates(track)[0] ?? null;
}

function Artwork({
  track,
  size,
  rounded = "rounded-xl",
  fluid = false,
  bare = false,
}: {
  track: Pick<Track, "id" | "title" | "artist" | "artworkUrl">;
  size: number;
  rounded?: string;
  fluid?: boolean;
  bare?: boolean;
}) {
  const frame = bare ? "" : "shadow-lg shadow-black/50 ring-1 ring-white/15";
  const style = fluid
    ? { width: "100%", aspectRatio: "1 / 1" }
    : { width: size, height: size };
  const candidates = useArtworkCandidates(track);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const candidatesKey = candidates.join("|");
  useEffect(() => setCandidateIdx(0), [candidatesKey]);
  const src = candidates[candidateIdx];
  if (src) {
    return (
      <img
        src={src}
        alt={`Portada de ${track.title}`}
        width={size}
        height={size}
        className={`${rounded} ${frame} shrink-0 object-cover`}
        style={style}
        loading="lazy"
        onError={() => setCandidateIdx((i) => i + 1)}
      />
    );
  }
  const hue = hueOf(`${track.artist} ${track.title}`);
  return (
    <div
      aria-hidden="true"
      className={`${rounded} ${frame} flex shrink-0 items-center justify-center text-white`}
      style={{
        ...style,
        background: `linear-gradient(140deg, hsl(${hue} 68% 42%), hsl(${(hue + 55) % 360} 72% 26%))`,
      }}
    >
      <MusicIcon size={Math.round(size * 0.42)} />
    </div>
  );
}

// Mosaico de portadas de una lista: 2x2 con portadas distintas si las
// hay; si no, la primera portada a todo el tamaño. Sin canciones,
// marcador con el icono de lista.
function PlaylistMosaic({
  tracks,
  size,
  rounded = "rounded-xl",
  fluid = false,
}: {
  tracks: Track[];
  size: number;
  rounded?: string;
  fluid?: boolean;
}) {
  const seen = new Set<string>();
  const covers: Track[] = [];
  for (const t of tracks) {
    const key = t.artworkUrl ?? `${t.album}||${t.artist}`;
    if (seen.has(key)) continue;
    seen.add(key);
    covers.push(t);
    if (covers.length === 4) break;
  }
  const boxStyle = fluid
    ? { width: "100%", height: "100%" }
    : { width: size, height: size };
  const first = covers[0];
  if (!first) {
    return (
      <span
        aria-hidden="true"
        className={`${rounded} flex shrink-0 items-center justify-center bg-[var(--surface-2)] text-[var(--dim)] ring-1 ring-white/10`}
        style={boxStyle}
      >
        {!fluid && <ListIcon size={Math.round(size * 0.45)} />}
      </span>
    );
  }
  if (covers.length < 4) {
    return fluid ? (
      <span className="block h-full w-full" aria-hidden="true">
        <Artwork track={first} size={size} rounded="rounded-none" fluid bare />
      </span>
    ) : (
      <Artwork track={first} size={size} rounded={rounded} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${rounded} grid shrink-0 grid-cols-2 overflow-hidden shadow-lg shadow-black/50 ring-1 ring-white/15`}
      style={boxStyle}
    >
      {covers.map((t) => (
        <Artwork key={t.id} track={t} size={size / 2} rounded="rounded-none" fluid bare />
      ))}
    </span>
  );
}

function BlurredArtworkBg({
  track,
  className,
}: {
  track: Pick<Track, "id" | "artworkUrl">;
  className: string;
}) {
  const src = useArtworkSrc(track);
  if (!src) return null;
  return (
    <img src={src} alt="" aria-hidden="true" className={className} loading="lazy" />
  );
}

function EqBars() {
  return (
    <span className="flex h-4 items-end gap-[2.5px]" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="eq-bar w-[3px] rounded-full bg-[var(--accent)]"
          style={{ height: 14, animationDelay: `${i * 0.18}s` }}
        />
      ))}
    </span>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Cerrar"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="sheet-up pb-safe relative max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] px-5 pt-3 shadow-2xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/25" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="display text-xl font-extrabold text-[var(--text)]">{title}</h2>
          <button
            type="button"
            aria-label="Cerrar panel"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--dim)]"
          >
            <XIcon size={18} />
          </button>
        </div>
        <div className="pb-5">{children}</div>
      </div>
    </div>
  );
}

function SheetAction({
  icon,
  label,
  danger = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-base font-medium transition active:scale-[0.99] active:bg-[var(--surface-2)] ${
        danger ? "text-red-500" : "text-[var(--text)]"
      }`}
    >
      <span className={danger ? "text-red-500" : "text-[var(--accent)]"}>{icon}</span>
      {label}
    </button>
  );
}

const inputCls =
  "w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base text-[var(--text)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)]";
const primaryBtn =
  "display flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-base font-extrabold text-[var(--on-accent)] shadow-[0_4px_0_rgba(0,0,0,0.4)] transition active:translate-y-0.5 active:shadow-none disabled:opacity-50";
const ghostBtn =
  "display flex items-center justify-center gap-2 rounded-full bg-[var(--surface-2)] px-5 py-3 text-base font-bold text-[var(--text)] ring-1 ring-[var(--border)] transition active:scale-[0.98] disabled:opacity-50";

// MusicP3 fuera de Muse: el proyecto abierto y autoalojado. No es un
// widget: al desplegar tu copia y añadirla a la pantalla de inicio
// queda un icono pequeño, como cualquier app, que abre el reproductor
// directamente a pantalla completa.
function MusicP3Card() {
  const [canInstall, setCanInstall] = useState(canPromptInstall);
  const standalone = isStandaloneApp();
  useEffect(
    () => onInstallAvailabilityChange(() => setCanInstall(canPromptInstall())),
    [],
  );
  return (
    <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
      <p className="text-base leading-relaxed">
        <strong>MusicP3</strong> es este reproductor como proyecto de{" "}
        <strong>código abierto y autoalojado</strong>: cada persona
        despliega su copia y conecta su propio bot, así nadie custodia tu
        música ni tu token. El código vive en{" "}
        <strong>github.com/keiriblest/musicp3</strong>, con licencia MIT
        para que otros lo mejoren.
      </p>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-base leading-relaxed">
        <li>
          Despliega tu copia desde el repositorio (Docker o un alojamiento
          con volumen persistente) y define tu{" "}
          <strong>contraseña de acceso</strong> y el{" "}
          <strong>token de tu bot</strong> en los ajustes seguros del
          alojamiento, nunca en un chat.
        </li>
        <li>
          Abre tu dirección en <strong>Safari</strong> y toca{" "}
          <strong>Compartir → Añadir a pantalla de inicio</strong>. Queda
          un <strong>icono pequeño</strong>, como cualquier app —nada de
          widget grande—, que abre MusicP3 directamente a pantalla
          completa.
        </li>
        <li>
          Entra con tu contraseña y sincroniza tu canal: tu biblioteca se
          reconstruye desde tu Telegram. Las descargas sin conexión
          empiezan de cero en la app nueva.
        </li>
      </ol>
      {standalone ? (
        <p className="mt-4 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-sm font-bold text-[var(--accent)]">
          Ya estás usando MusicP3 como app instalada.
        </p>
      ) : canInstall ? (
        <button
          type="button"
          className={`${primaryBtn} mt-4 w-full`}
          onClick={() => void promptInstall()}
        >
          <DownloadIcon size={18} /> Instalar MusicP3 como app
        </button>
      ) : (
        <p className="mt-4 text-sm leading-relaxed text-[var(--dim)]">
          En el iPhone la instalación se hace desde Safari con «Añadir a
          pantalla de inicio»; tu biblioteca vive en tu servidor y en tu
          Telegram, y lo descargado en este teléfono suena sin conexión.
        </p>
      )}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    // Sin conexión debe fallar enseguida para mostrar la biblioteca
    // guardada, no quedarse pausada esperando red.
    networkMode: "always",
  });
  // Sin conexión: la última biblioteca guardada en el iPhone se muestra
  // tal cual (con sus portadas y letras locales) y suena lo descargado.
  const [snapshot, setSnapshot] = useState<{ data: State; at: number } | null>(null);
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  useEffect(() => {
    void loadLibrarySnapshot<State>().then((saved) => {
      if (!saved) return;
      // Copia guardada por la versión anterior: las fichas venían de
      // Wikipedia y ahora la fuente es Apple Music. Se limpian (la
      // foto subida a mano se conserva) y se borran del iPhone las
      // fotos antiguas para que no reaparezcan sin conexión.
      const artists = (saved.state.artists ?? []).map((profile) => {
        if (!("wikiUrl" in profile)) return profile;
        if (profile.photoSource !== "manual") {
          void photoDelete(profile.name);
        }
        return {
          ...profile,
          bio: null,
          genre: null,
          appleUrl: null,
          profileCheckedAt: null,
          photoUrl:
            profile.photoSource === "manual" ? profile.photoUrl : null,
          photoSource:
            profile.photoSource === "manual" ||
            profile.photoSource === "hidden"
              ? profile.photoSource
              : null,
        };
      });
      setSnapshot({
        data: { ...saved.state, artists },
        at: saved.at,
      });
    });
    void requestPersistentStorage();
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  useEffect(() => {
    if (state.data) void saveLibrarySnapshot(state.data);
  }, [state.data]);
  const data = state.data ?? snapshot?.data;
  const usingSnapshot = !state.data && Boolean(snapshot);
  const tracks = useMemo(() => data?.tracks ?? [], [data]);
  const playlists = useMemo(() => data?.playlists ?? [], [data]);
  // Fichas de artista del servidor (foto original, biografía…); una
  // copia guardada antigua puede no traerlas todavía.
  const artistProfiles = useMemo(() => data?.artists ?? [], [data]);
  const profileByNorm = useMemo(
    () => new Map(artistProfiles.map((p) => [normKey(p.name), p])),
    [artistProfiles],
  );
  // La ficha antigua de «Tyler» vale para «Tyler, The Creator»
  // mientras el servidor la renombra al volver a buscarla.
  const profileFor = useCallback(
    (name: string): ArtistProfile | undefined =>
      profileByNorm.get(normKey(name)) ??
      (name.includes(",")
        ? profileByNorm.get(normKey(name.split(",")[0] ?? ""))
        : undefined),
    [profileByNorm],
  );
  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const [tab, setTab] = useState<Tab>("inicio");
  const [accent, setAccent] = useState<string>(loadAccent);
  // Antes del primer pintado, para que no se vea el color por defecto.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--on-accent", onAccentFor(accent));
  }, [accent]);
  const chooseAccent = useCallback((value: string) => {
    if (!isHexColor(value)) return;
    const normalized = value.toLowerCase();
    setAccent(normalized);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, normalized);
    } catch {
      // Sin almacenamiento disponible, el color dura esta sesión.
    }
  }, []);
  const [notice, setNotice] = useState("");
  const [lyricsDownloading, setLyricsDownloading] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("todas");
  const [artistDetail, setArtistDetail] = useState<string | null>(null);
  const [albumDetail, setAlbumDetail] = useState<string | null>(null);
  const [playlistDetail, setPlaylistDetail] = useState<number | null>(null);
  const [smartDetail, setSmartDetail] = useState<SmartListKey | null>(null);
  const [artistSearch, setArtistSearch] = useState("");
  const [artistFilter, setArtistFilter] = useState<ArtistFilter>("todos");

  // ---- reproductor ----
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [queueIds, setQueueIds] = useState<number[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("off");
  const [playerOpen, setPlayerOpen] = useState(false);
  const [playerPanel, setPlayerPanel] = useState<"cover" | "lyrics" | "queue">("cover");
  const [sleepSheetOpen, setSleepSheetOpen] = useState(false);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepAtTrackEnd, setSleepAtTrackEnd] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Descargas de audio en curso, compartidas entre reproducción, precarga
  // de la siguiente canción y descarga sin conexión: cada archivo se
  // descarga una sola vez aunque se pida por varias vías a la vez.
  const inFlightRef = useRef(new Map<number, Promise<Blob>>());
  const remoteUrlRef = useRef(new Map<number, Promise<string>>());
  const loadSeqRef = useRef(0);
  const playCountedRef = useRef(false);
  const restoredRef = useRef(false);
  const restoredPositionRef = useRef(0);
  const lastSavedPosRef = useRef(0);
  const autoSyncRef = useRef(false);

  const currentId = order.length > 0 ? queueIds[order[pos] ?? 0] : undefined;
  const current = currentId !== undefined ? trackById.get(currentId) : undefined;
  const nextQueueIdx =
    pos + 1 < order.length
      ? order[pos + 1]
      : repeat === "all" && order.length > 1
        ? order[0]
        : undefined;
  const nextTrackId = nextQueueIdx !== undefined ? queueIds[nextQueueIdx] : undefined;
  const nextTrack = nextTrackId !== undefined ? trackById.get(nextTrackId) : undefined;

  // ---- descargas / caché local ----
  const [downloadedIds, setDownloadedIds] = useState<Set<number>>(new Set());
  const [cachedIds, setCachedIds] = useState<Set<number>>(new Set());
  const [offlineBytes, setOfflineBytes] = useState({
    download: 0,
    cache: 0,
    artwork: 0,
  });
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  // Portadas, fotos y letras guardadas en el iPhone para el modo sin
  // conexión. Las URL locales se recrean al refrescar y se revocan las
  // anteriores para no fugar memoria.
  const [artworkUrls, setArtworkUrls] = useState<Map<number, string>>(new Map());
  const [artworkSources, setArtworkSources] = useState<Map<number, string>>(
    new Map(),
  );
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  const [photoSources, setPhotoSources] = useState<Map<string, string>>(
    new Map(),
  );
  const [lyricsIds, setLyricsIds] = useState<Set<number>>(new Set());
  const [lyricsFoundIds, setLyricsFoundIds] = useState<Set<number>>(new Set());
  const localUrlCacheRef = useRef(
    new Map<string, { sourceUrl: string; url: string }>(),
  );

  const refreshOffline = useCallback(async () => {
    const [all, artwork, photos, lyrics] = await Promise.all([
      offlineList(),
      artworkList(),
      photoList(),
      lyricsList(),
    ]);
    setDownloadedIds(new Set(all.filter((e) => e.kind === "download").map((e) => e.id)));
    setCachedIds(new Set(all.filter((e) => e.kind === "cache").map((e) => e.id)));
    setOfflineBytes({
      download: all.filter((e) => e.kind === "download").reduce((a, e) => a + e.size, 0),
      cache: all.filter((e) => e.kind === "cache").reduce((a, e) => a + e.size, 0),
      artwork:
        artwork.reduce((a, e) => a + e.size, 0) +
        photos.reduce((a, e) => a + e.size, 0),
    });
    // Las URL locales se reutilizan mientras la imagen no cambie, para
    // que las portadas no parpadeen en cada refresco.
    const cache = localUrlCacheRef.current;
    const seen = new Set<string>();
    const localUrl = (key: string, sourceUrl: string, blob: Blob) => {
      seen.add(key);
      const existing = cache.get(key);
      if (existing && existing.sourceUrl === sourceUrl) return existing.url;
      if (existing) {
        const stale = existing.url;
        setTimeout(() => URL.revokeObjectURL(stale), 4000);
      }
      const url = URL.createObjectURL(blob);
      cache.set(key, { sourceUrl, url });
      return url;
    };
    const nextArtwork = new Map<number, string>();
    const nextSources = new Map<number, string>();
    for (const entry of artwork) {
      nextArtwork.set(
        entry.id,
        localUrl(`artwork:${entry.id}`, entry.sourceUrl, entry.blob),
      );
      nextSources.set(entry.id, entry.sourceUrl);
    }
    const nextPhotos = new Map<string, string>();
    const nextPhotoSources = new Map<string, string>();
    for (const entry of photos) {
      nextPhotos.set(
        normKey(entry.name),
        localUrl(`photo:${entry.name}`, entry.sourceUrl, entry.blob),
      );
      nextPhotoSources.set(normKey(entry.name), entry.sourceUrl);
    }
    for (const [key, entry] of cache) {
      if (!seen.has(key)) {
        cache.delete(key);
        const stale = entry.url;
        setTimeout(() => URL.revokeObjectURL(stale), 4000);
      }
    }
    setArtworkUrls(nextArtwork);
    setArtworkSources(nextSources);
    setPhotoUrls(nextPhotos);
    setPhotoSources(nextPhotoSources);
    setLyricsIds(new Set(lyrics.map((e) => e.id)));
    setLyricsFoundIds(
      new Set(lyrics.filter((e) => e.found).map((e) => e.id)),
    );
  }, []);

  useEffect(() => {
    void refreshOffline();
  }, [refreshOffline]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4200);
    return () => clearTimeout(t);
  }, [notice]);

  const invalidate = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    [queryClient],
  );

  // Al recuperar la conexión, la biblioteca guardada se refresca sola.
  useEffect(() => {
    if (online && usingSnapshot) void invalidate();
  }, [online, usingSnapshot, invalidate]);

  // Descarga el audio de una canción una sola vez: si la reproducción, la
  // precarga de la siguiente y la descarga sin conexión coinciden, comparten
  // la misma petición en vez de bajar el archivo dos o tres veces.
  const getRemoteUrl = useCallback((track: Track): Promise<string> => {
    const existing = remoteUrlRef.current.get(track.id);
    if (existing) return existing;
    const promise = api.getTrackAudio({ trackId: track.id }).then((r) => r.url);
    remoteUrlRef.current.set(track.id, promise);
    void promise.catch(() => {
      if (remoteUrlRef.current.get(track.id) === promise) {
        remoteUrlRef.current.delete(track.id);
      }
    });
    return promise;
  }, []);

  const fetchRemoteBlob = useCallback(
    (track: Track): Promise<Blob> => {
      const existing = inFlightRef.current.get(track.id);
      if (existing) return existing;
      const promise = (async () => {
        const url = await getRemoteUrl(track);
        const res = await fetch(url);
        if (!res.ok)
          throw new Error("No se pudo descargar la canción. Revisa tu conexión.");
        return res.blob();
      })();
      inFlightRef.current.set(track.id, promise);
      void promise
        .catch(() => {})
        .finally(() => {
          if (inFlightRef.current.get(track.id) === promise) {
            inFlightRef.current.delete(track.id);
          }
        });
      return promise;
    },
    [getRemoteUrl],
  );

  // Deja la canción en la caché del iPhone (si no estaba ya) para que suene
  // al instante y sin gastar datos. Se usa al reproducir y para precargar
  // la siguiente de la cola.
  const ensureCached = useCallback(
    async (track: Track): Promise<Blob> => {
      const local = await offlineGet(track.id);
      if (local) return local.blob;
      const blob = await fetchRemoteBlob(track);
      await offlinePut({
        id: track.id,
        kind: "cache",
        blob,
        size: blob.size,
        at: Date.now(),
      }).catch(() => {});
      await refreshOffline();
      return blob;
    },
    [fetchRemoteBlob, refreshOffline],
  );

  // Guarda en el iPhone la portada y la letra de una canción, para que
  // sin conexión se vea y se cante igual que con red. Best effort: si
  // algo falla, la descarga de audio no se resiente.
  const ensureOfflineExtras = useCallback(
    async (
      track: Track,
      opts: { lyrics?: boolean } = {},
    ): Promise<"saved" | "not-found" | "failed" | "already" | "skipped"> => {
      const jobs: Promise<void>[] = [];
      if (track.artworkUrl && artworkSources.get(track.id) !== track.artworkUrl) {
        const url = track.artworkUrl;
        jobs.push(
          (async () => {
            const res = await fetch(url);
            if (!res.ok) return;
            const blob = await res.blob();
            await artworkPut({
              id: track.id,
              blob,
              size: blob.size,
              at: Date.now(),
              sourceUrl: url,
            });
          })().catch(() => {}),
        );
      }
      let lyricsStatus: "saved" | "not-found" | "failed" | "already" | "skipped" =
        "skipped";
      if (opts.lyrics) {
        jobs.push(
          (async () => {
            // Se mira lo guardado de verdad, no el estado en memoria:
            // con descargas en bloque el estado va por detrás y se
            // repetían búsquedas o se daban por guardadas sin estarlo.
            const existing = await lyricsGet(track.id);
            if (existing?.found) {
              lyricsStatus = "already";
              return;
            }
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                const result = await api.getLyrics({
                  trackId: track.id,
                  force: false,
                });
                if (result.found) {
                  await lyricsPut({
                    id: track.id,
                    synced: result.synced,
                    plain: result.plain,
                    found: true,
                    at: Date.now(),
                  });
                  lyricsStatus = "saved";
                  return;
                }
                if (result.checked) {
                  await lyricsPut({
                    id: track.id,
                    synced: null,
                    plain: null,
                    found: false,
                    at: Date.now(),
                  });
                  lyricsStatus = "not-found";
                  return;
                }
                // LRCLIB no respondió: no se guarda como «sin letra»,
                // se reintenta una vez y si no, queda pendiente.
                lyricsStatus = "failed";
              } catch {
                lyricsStatus = "failed";
              }
              if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 1500));
              }
            }
          })(),
        );
      }
      if (jobs.length > 0) {
        await Promise.all(jobs);
        await refreshOffline();
      }
      return lyricsStatus;
    },
    [artworkSources, refreshOffline],
  );

  const photoAttemptRef = useRef(new Set<string>());
  const cachePhoto = useCallback(
    (name: string, url: string) => {
      if (photoSources.get(normKey(name)) === url) return;
      const attemptKey = `${name}:${url}`;
      if (photoAttemptRef.current.has(attemptKey)) return;
      photoAttemptRef.current.add(attemptKey);
      void (async () => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const blob = await res.blob();
          await photoPut({
            name,
            blob,
            size: blob.size,
            at: Date.now(),
            sourceUrl: url,
          });
          await refreshOffline();
        } catch {
          /* la foto es un extra */
        }
      })();
    },
    [photoSources, refreshOffline],
  );

  // Si el servidor ya no tiene foto de un artista (p. ej. las de
  // Wikipedia al pasar la fuente a Apple Music, o una quitada), su
  // copia guardada en el iPhone se borra para que no reaparezca.
  useEffect(() => {
    if (!online || !state.data) return;
    const stale = new Set(
      artistProfiles
        .filter((p) => !p.photoUrl && photoSources.has(normKey(p.name)))
        .map((p) => normKey(p.name)),
    );
    if (stale.size === 0) return;
    void (async () => {
      const entries = await photoList();
      for (const entry of entries) {
        if (stale.has(normKey(entry.name))) await photoDelete(entry.name);
      }
      await refreshOffline();
    })();
  }, [online, state.data, artistProfiles, photoSources, refreshOffline]);

  // Con red, las fotos de artista se guardan solas en el iPhone, como
  // las portadas: la ficha se ve igual sin conexión.
  const photoCacheAttemptRef = useRef(new Set<string>());
  useEffect(() => {
    if (!online || artistProfiles.length === 0) return;
    const missing = artistProfiles.filter(
      (p) =>
        p.photoUrl &&
        photoSources.get(normKey(p.name)) !== p.photoUrl &&
        !photoCacheAttemptRef.current.has(`${p.name}:${p.photoUrl}`),
    );
    if (missing.length === 0) return;
    missing.forEach((p) =>
      photoCacheAttemptRef.current.add(`${p.name}:${p.photoUrl}`),
    );
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        let idx = 0;
        const workers = Array.from(
          { length: Math.min(2, missing.length) },
          async () => {
            while (!cancelled && idx < missing.length) {
              const profile = missing[idx++];
              if (!profile?.photoUrl) continue;
              try {
                const res = await fetch(profile.photoUrl, {
                  priority: "low",
                } as RequestInit);
                if (!res.ok) continue;
                const blob = await res.blob();
                await photoPut({
                  name: profile.name,
                  blob,
                  size: blob.size,
                  at: Date.now(),
                  sourceUrl: profile.photoUrl,
                });
              } catch {
                /* se reintentará en otra sesión */
              }
            }
          },
        );
        await Promise.all(workers);
        if (!cancelled) await refreshOffline();
      })();
    }, 2500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [online, artistProfiles, photoSources, refreshOffline]);

  // Con red, las portadas de toda la biblioteca se guardan solas en el
  // iPhone (pesan poco) y las letras de lo descargado también: así, si
  // abres la app sin conexión, todo se ve como siempre.
  const artworkCacheAttemptRef = useRef(new Set<string>());
  useEffect(() => {
    if (!online || tracks.length === 0) return;
    const missing = tracks
      .filter(
        (t) =>
          t.artworkUrl &&
          artworkSources.get(t.id) !== t.artworkUrl &&
          !artworkCacheAttemptRef.current.has(`${t.id}:${t.artworkUrl}`),
      )
      .sort((a, b) => {
        const rank = (t: Track) =>
          downloadedIds.has(t.id) ? 0 : cachedIds.has(t.id) ? 1 : 2;
        return rank(a) - rank(b);
      });
    if (missing.length === 0) return;
    missing.forEach((t) =>
      artworkCacheAttemptRef.current.add(`${t.id}:${t.artworkUrl}`),
    );
    let cancelled = false;
    // Un respiro al abrir: primero la música y la sincronización,
    // luego esta copia en segundo plano.
    const timer = setTimeout(() => {
    void (async () => {
      let idx = 0;
      const workers = Array.from(
        { length: Math.min(2, missing.length) },
        async () => {
          while (!cancelled && idx < missing.length) {
            const track = missing[idx++];
            if (!track?.artworkUrl) continue;
            try {
              const res = await fetch(track.artworkUrl, {
                priority: "low",
              } as RequestInit);
              if (!res.ok) continue;
              const blob = await res.blob();
              await artworkPut({
                id: track.id,
                blob,
                size: blob.size,
                at: Date.now(),
                sourceUrl: track.artworkUrl,
              });
            } catch {
              /* se reintentará en otra sesión */
            }
          }
        },
      );
      await Promise.all(workers);
      if (!cancelled) await refreshOffline();
    })();
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [online, tracks, artworkSources, downloadedIds, cachedIds, refreshOffline]);

  const lyricsAttemptRef = useRef(new Set<number>());
  useEffect(() => {
    if (!online || (downloadedIds.size === 0 && cachedIds.size === 0)) return;
    const missing = tracks.filter(
      (t) =>
        (downloadedIds.has(t.id) || cachedIds.has(t.id)) &&
        !lyricsIds.has(t.id) &&
        !lyricsAttemptRef.current.has(t.id),
    );
    if (missing.length === 0) return;
    missing.forEach((t) => lyricsAttemptRef.current.add(t.id));
    let cancelled = false;
    void (async () => {
      let idx = 0;
      const workers = Array.from(
        { length: Math.min(3, missing.length) },
        async () => {
          while (!cancelled && idx < missing.length) {
            const track = missing[idx++];
            if (!track) break;
            const status = await ensureOfflineExtras(track, { lyrics: true });
            if (status === "failed") {
              // No queda bloqueada toda la sesión: en un minuto se
              // vuelve a intentar sola.
              setTimeout(() => {
                lyricsAttemptRef.current.delete(track.id);
                void refreshOffline();
              }, 60_000);
            }
          }
        },
      );
      await Promise.all(workers);
      if (!cancelled) await refreshOffline();
    })();
    return () => {
      cancelled = true;
    };
  }, [
    online,
    tracks,
    downloadedIds,
    cachedIds,
    lyricsIds,
    ensureOfflineExtras,
    refreshOffline,
  ]);

  const loadAndPlay = useCallback(
    async (track: Track, opts: { startAt?: number } = {}) => {
      const audio = audioRef.current;
      if (!audio) return;
      const seq = ++loadSeqRef.current;
      playCountedRef.current = false;
      restoredPositionRef.current = 0;
      setLoadingId(track.id);
      setCurrentTime(opts.startAt ?? 0);
      setDuration(track.durationSec || 0);
      const playSrc = async (src: string, isObjectUrl: boolean) => {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = isObjectUrl ? src : null;
        audio.src = src;
        if (opts.startAt && opts.startAt > 0) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            audio.addEventListener("loadedmetadata", done, { once: true });
            setTimeout(done, 1500);
          });
          if (seq !== loadSeqRef.current) return;
          audio.currentTime = opts.startAt;
          setCurrentTime(opts.startAt);
        }
        await audio.play();
        if (seq !== loadSeqRef.current) return;
        setIsPlaying(true);
        playCountedRef.current = true;
        void api.recordPlay({ trackId: track.id }).then(invalidate).catch(() => {});
      };
      try {
        const local = await offlineGet(track.id);
        if (seq !== loadSeqRef.current) return;
        if (local) {
          await playSrc(URL.createObjectURL(local.blob), true);
          return;
        }
        // Una sola descarga sirve para sonar y para la caché: antes el
        // archivo bajaba dos veces (streaming + guardado en caché). Con
        // buena conexión la descarga termina en menos de dos segundos y
        // suena desde la caché; si la red va lenta, no se espera: suena en
        // streaming al instante y la caché se completa en segundo plano.
        const cachedPromise = ensureCached(track);
        const raced = await Promise.race([
          cachedPromise.then(
            (blob) => ({ blob }) as { blob: Blob },
            (error: unknown) => ({ error }) as { error: unknown },
          ),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
        ]);
        if (seq !== loadSeqRef.current) return;
        if (raced && "blob" in raced) {
          await playSrc(URL.createObjectURL(raced.blob), true);
        } else if (raced && "error" in raced) {
          throw raced.error;
        } else {
          void cachedPromise.catch(() => {});
          const url = await getRemoteUrl(track);
          if (seq !== loadSeqRef.current) return;
          await playSrc(url, false);
        }
      } catch (e) {
        if (seq !== loadSeqRef.current) return;
        setIsPlaying(false);
        setNotice(
          e instanceof Error
            ? e.message
            : "No se pudo reproducir. Revisa tu conexión.",
        );
      } finally {
        if (seq === loadSeqRef.current) setLoadingId(null);
      }
    },
    [ensureCached, getRemoteUrl, invalidate],
  );

  // Precarga la siguiente canción de la cola mientras suena la actual, para
  // que el cambio sea inmediato y sin pausa. Con el ahorro de datos del
  // sistema activado no se precarga nada.
  useEffect(() => {
    if (!online || !isPlaying || !nextTrack || nextTrack.tooLarge) return;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (connection?.saveData) return;
    const timer = setTimeout(() => {
      void ensureCached(nextTrack).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [online, isPlaying, nextTrack, ensureCached]);

  const playFromList = useCallback(
    (list: Track[], start: Track, shuffleOverride?: boolean) => {
      // Sin conexión la cola solo puede llevar lo que ya está en el
      // iPhone (descargado o en caché); el resto se salta sin errores.
      const playable = list.filter(
        (t) =>
          !t.tooLarge &&
          (online || downloadedIds.has(t.id) || cachedIds.has(t.id)),
      );
      if (!playable.some((t) => t.id === start.id)) {
        setNotice(
          online
            ? "Esa canción no se puede reproducir."
            : `«${start.title}» no está descargada. Sin conexión solo suena lo descargado y lo que tengas en caché.`,
        );
        return;
      }
      const ids = playable.map((t) => t.id);
      const startIdx = Math.max(0, ids.indexOf(start.id));
      const useShuffle = shuffleOverride ?? shuffle;
      if (shuffleOverride !== undefined) setShuffle(shuffleOverride);
      let ord = ids.map((_, i) => i);
      if (useShuffle) {
        const rest = ord.filter((i) => i !== startIdx);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = rest[i] ?? 0;
          rest[i] = rest[j] ?? 0;
          rest[j] = tmp;
        }
        ord = [startIdx, ...rest];
        setPos(0);
      } else {
        setPos(startIdx);
      }
      setQueueIds(ids);
      setOrder(ord);
      void loadAndPlay(start);
    },
    [loadAndPlay, shuffle, online, downloadedIds, cachedIds],
  );

  const goToPos = useCallback(
    (nextPos: number) => {
      const id = queueIds[order[nextPos] ?? 0];
      const track = id !== undefined ? trackById.get(id) : undefined;
      if (!track) return;
      setPos(nextPos);
      void loadAndPlay(track);
    },
    [queueIds, order, trackById, loadAndPlay],
  );

  const next = useCallback(
    (auto = false) => {
      if (auto && sleepAtTrackEnd) {
        const audio = audioRef.current;
        if (audio) audio.pause();
        setIsPlaying(false);
        setSleepAtTrackEnd(false);
        setNotice("Temporizador: reproducción pausada al terminar la canción.");
        return;
      }
      if (auto && repeat === "one") {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          void audio.play();
        }
        return;
      }
      if (pos + 1 < order.length) {
        goToPos(pos + 1);
      } else if (repeat === "all" && order.length > 0) {
        goToPos(0);
      } else {
        setIsPlaying(false);
      }
    },
    [pos, order.length, repeat, goToPos, sleepAtTrackEnd],
  );

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    if (pos > 0) goToPos(pos - 1);
    else if (audio) audio.currentTime = 0;
  }, [pos, goToPos]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else if (audio.src) {
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          if (!playCountedRef.current) {
            playCountedRef.current = true;
            void api.recordPlay({ trackId: current.id }).then(invalidate).catch(() => {});
          }
        })
        .catch(() => {
          void loadAndPlay(current, { startAt: restoredPositionRef.current });
        });
    } else {
      // Canción restaurada de la sesión anterior: suena desde donde ibas.
      void loadAndPlay(current, { startAt: restoredPositionRef.current });
    }
  }, [isPlaying, current, loadAndPlay, invalidate]);

  const toggleShuffle = useCallback(() => {
    setShuffle((prevShuffle) => {
      const turningOn = !prevShuffle;
      if (queueIds.length > 0) {
        const currentQueueIdx = order[pos] ?? 0;
        if (turningOn) {
          const rest = queueIds.map((_, i) => i).filter((i) => i !== currentQueueIdx);
          for (let i = rest.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = rest[i] ?? 0;
            rest[i] = rest[j] ?? 0;
            rest[j] = tmp;
          }
          setOrder([currentQueueIdx, ...rest]);
          setPos(0);
        } else {
          setOrder(queueIds.map((_, i) => i));
          setPos(currentQueueIdx);
        }
      }
      return turningOn;
    });
  }, [queueIds, order, pos]);

  // ---- cola editable ----
  const addToQueue = useCallback(
    (track: Track, where: "next" | "end") => {
      if (track.tooLarge) {
        setNotice(
          "Este archivo supera los 20 MB que un bot puede entregar. Súbelo a tu canal como MP3 o AAC.",
        );
        return;
      }
      if (!online && !downloadedIds.has(track.id) && !cachedIds.has(track.id)) {
        setNotice(
          `«${track.title}» no está descargada. Sin conexión solo suena lo descargado y lo que tengas en caché.`,
        );
        return;
      }
      if (queueIds.length === 0 || !current) {
        playFromList([track], track);
        setNotice(`Sonando ahora: ${track.title}`);
        return;
      }
      const newIdx = queueIds.length;
      setQueueIds([...queueIds, track.id]);
      if (where === "next") {
        const ord = [...order];
        ord.splice(pos + 1, 0, newIdx);
        setOrder(ord);
        setNotice(`«${track.title}» sonará a continuación.`);
      } else {
        setOrder([...order, newIdx]);
        setNotice(`«${track.title}» añadida al final de la cola.`);
      }
    },
    [queueIds, order, pos, current, playFromList, online, downloadedIds, cachedIds],
  );

  const removeFromQueue = useCallback(
    (queuePos: number) => {
      if (queuePos === pos) return;
      setOrder(order.filter((_, i) => i !== queuePos));
      if (queuePos < pos) setPos(pos - 1);
    },
    [order, pos],
  );

  // ---- temporizador de apagado ----
  const sleepRemainingSec =
    sleepEndsAt !== null ? Math.max(0, Math.ceil((sleepEndsAt - nowMs) / 1000)) : null;
  useEffect(() => {
    if (sleepEndsAt === null) return;
    setNowMs(Date.now());
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    const fire = setTimeout(
      () => {
        const audio = audioRef.current;
        if (audio) audio.pause();
        setIsPlaying(false);
        setSleepEndsAt(null);
        setNotice("Temporizador: reproducción pausada.");
      },
      Math.max(0, sleepEndsAt - Date.now()),
    );
    return () => {
      clearInterval(tick);
      clearTimeout(fire);
    };
  }, [sleepEndsAt]);

  // ---- memoria de sesión: cola, canción, posición, aleatorio y repetición
  // se restauran al cerrar y reabrir la app (en pausa, sin gastar datos
  // hasta que pulses reproducir). ----
  const playbackRef = useRef({
    queueIds,
    order,
    pos,
    shuffle,
    repeat,
    currentTime,
  });
  useEffect(() => {
    playbackRef.current = { queueIds, order, pos, shuffle, repeat, currentTime };
  }, [queueIds, order, pos, shuffle, repeat, currentTime]);

  const savePlayback = useCallback((timeOverride?: number) => {
    if (!restoredRef.current) return;
    const p = playbackRef.current;
    try {
      if (p.queueIds.length === 0) {
        localStorage.removeItem("musicp3-playback-v1");
        return;
      }
      const position = timeOverride ?? p.currentTime;
      lastSavedPosRef.current = position;
      localStorage.setItem(
        "musicp3-playback-v1",
        JSON.stringify({
          queueIds: p.queueIds,
          order: p.order,
          pos: p.pos,
          shuffle: p.shuffle,
          repeat: p.repeat,
          position,
        }),
      );
    } catch {
      /* sin almacenamiento local: no se puede recordar la sesión */
    }
  }, []);

  useEffect(() => {
    if (!data || restoredRef.current) return;
    restoredRef.current = true;
    if (tracks.length === 0) return;
    try {
      const raw = localStorage.getItem("musicp3-playback-v1");
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        queueIds?: unknown;
        order?: unknown;
        pos?: unknown;
        shuffle?: unknown;
        repeat?: unknown;
        position?: unknown;
      };
      const savedIds = Array.isArray(saved.queueIds)
        ? saved.queueIds.filter((id): id is number => typeof id === "number")
        : [];
      const keptIds: number[] = [];
      const indexMap = new Map<number, number>();
      savedIds.forEach((id, oldIdx) => {
        const t = trackById.get(id);
        if (t && !t.tooLarge) {
          indexMap.set(oldIdx, keptIds.length);
          keptIds.push(id);
        }
      });
      if (keptIds.length === 0) return;
      let ord = (Array.isArray(saved.order) ? saved.order : [])
        .filter((i): i is number => typeof i === "number" && indexMap.has(i))
        .map((i) => indexMap.get(i) ?? 0);
      if (ord.length === 0) ord = keptIds.map((_, i) => i);
      const savedPos =
        typeof saved.pos === "number" && saved.pos >= 0 && saved.pos < ord.length
          ? Math.floor(saved.pos)
          : 0;
      const trackId = keptIds[ord[savedPos] ?? 0];
      const track = trackId !== undefined ? trackById.get(trackId) : undefined;
      if (!track) return;
      let position =
        typeof saved.position === "number" && saved.position > 2 ? saved.position : 0;
      if (track.durationSec > 0 && position > track.durationSec - 3) position = 0;
      setQueueIds(keptIds);
      setOrder(ord);
      setPos(savedPos);
      setShuffle(saved.shuffle === true);
      setRepeat(saved.repeat === "all" || saved.repeat === "one" ? saved.repeat : "off");
      setCurrentTime(position);
      setDuration(track.durationSec || 0);
      restoredPositionRef.current = position;
      lastSavedPosRef.current = position;
    } catch {
      /* sesión guardada ilegible: se empieza de cero */
    }
  }, [data, tracks, trackById]);

  useEffect(() => {
    savePlayback();
  }, [queueIds, order, pos, shuffle, repeat, savePlayback]);

  useEffect(() => {
    if (Math.abs(currentTime - lastSavedPosRef.current) >= 5) {
      savePlayback(currentTime);
    }
  }, [currentTime, savePlayback]);

  useEffect(() => {
    const save = () => {
      const audio = audioRef.current;
      savePlayback(audio && audio.src ? audio.currentTime : undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [savePlayback]);

  // Pantalla de bloqueo / AirPods
  useEffect(() => {
    if (!current || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist || "Artista desconocido",
      album: current.album || "",
      artwork: artworkCandidates(current, artworkUrls, artworkSources, online)[0]
        ? [
            {
              src:
                artworkCandidates(current, artworkUrls, artworkSources, online)[0] ??
                "",
              sizes:
                current.artworkWidth > 0 && current.artworkHeight > 0
                  ? `${current.artworkWidth}x${current.artworkHeight}`
                  : "1200x1200",
              type: "image/jpeg",
            },
          ]
        : [],
    });
    navigator.mediaSession.setActionHandler("play", () => {
      if (!isPlaying) togglePlay();
    });
    navigator.mediaSession.setActionHandler("pause", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    navigator.mediaSession.setActionHandler("stop", () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    });
    navigator.mediaSession.setActionHandler("nexttrack", () => next());
    navigator.mediaSession.setActionHandler("previoustrack", prev);
    // Avance y retroceso desde la pantalla de bloqueo y los AirPods.
    navigator.mediaSession.setActionHandler("seekbackward", (details) => {
      const audio = audioRef.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 10;
      if (audio.src) {
        audio.currentTime = Math.max(0, audio.currentTime - offset);
        setCurrentTime(audio.currentTime);
      } else {
        restoredPositionRef.current = Math.max(
          0,
          restoredPositionRef.current - offset,
        );
        setCurrentTime(restoredPositionRef.current);
      }
    });
    navigator.mediaSession.setActionHandler("seekforward", (details) => {
      const audio = audioRef.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 10;
      if (audio.src) {
        const limit = Number.isFinite(audio.duration) ? audio.duration : Infinity;
        audio.currentTime = Math.min(limit, audio.currentTime + offset);
        setCurrentTime(audio.currentTime);
      } else {
        restoredPositionRef.current += offset;
        setCurrentTime(restoredPositionRef.current);
      }
    });
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      const audio = audioRef.current;
      if (!audio || details.seekTime === undefined) return;
      if (audio.src) {
        if (details.fastSeek && "fastSeek" in audio) audio.fastSeek(details.seekTime);
        else audio.currentTime = details.seekTime;
      } else {
        restoredPositionRef.current = details.seekTime;
      }
      setCurrentTime(details.seekTime);
    });
  }, [current, togglePlay, next, prev, isPlaying, artworkUrls, artworkSources, online]);

  // Posición para la pantalla de bloqueo: barra de progreso y tiempos.
  const positionSecond = Math.floor(currentTime);
  useEffect(() => {
    if (!current || !("mediaSession" in navigator)) return;
    if (!("setPositionState" in navigator.mediaSession)) return;
    const total = duration > 0 ? duration : current.durationSec;
    if (!total || total <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: total,
        playbackRate: audioRef.current?.playbackRate ?? 1,
        position: Math.min(Math.max(0, positionSecond), total),
      });
    } catch {
      /* posición no válida en este navegador */
    }
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [current, duration, positionSecond, isPlaying]);

  // ---- acciones ----
  const sync = useMutation({
    mutationFn: (auto: boolean) => api.syncTelegram({}).then((r) => ({ ...r, auto })),
    onSuccess: (r) => {
      // La sincronización automática solo avisa si entró música nueva.
      if (!r.auto || r.added > 0) setNotice(r.message);
      void invalidate();
    },
    onError: (e, auto) => {
      if (!auto) {
        setNotice(e instanceof Error ? e.message : "La sincronización falló.");
      }
    },
  });
  const { mutate: syncMutate, isPending: syncPending } = sync;

  // Al abrir, si hay bot conectado, la música nueva de tu canal entra sola.
  // Como mucho una vez cada 10 minutos por sesión para no repetir llamadas
  // si abres y cierras la app varias veces seguidas.
  useEffect(() => {
    if (!online || !data?.connected || autoSyncRef.current || syncPending) return;
    try {
      const last = Number(sessionStorage.getItem("auto-sync-at") ?? 0);
      if (Date.now() - last < 10 * 60 * 1000) {
        autoSyncRef.current = true;
        return;
      }
      sessionStorage.setItem("auto-sync-at", String(Date.now()));
    } catch {
      /* sin sessionStorage basta el control por sesión */
    }
    autoSyncRef.current = true;
    syncMutate(true);
  }, [online, data?.connected, syncPending, syncMutate]);

  // Portadas por revisar: las que faltan y las que aún no se han
  // comprobado contra el archivo. La portada buena es la incrustada
  // en el propio archivo; solo si no trae ninguna se busca fuera.
  // Se revisan solas al abrir (una vez por canción y sesión) y a
  // mano desde Ajustes.
  const needsArtworkIds = useMemo(
    () =>
      tracks
        .filter((t) => !t.artworkUrl || !t.artworkSource)
        .map((t) => t.id),
    [tracks],
  );
  // La revisión va por tandas con presupuesto de tiempo en el
  // servidor: se encadenan llamadas excluyendo las ya comprobadas
  // hasta acabar, y se avisa una sola vez con el total.
  const artworkRunRef = useRef<{
    active: boolean;
    excludeIds: number[];
    improved: number;
    embedded: number;
    retries: number;
  }>({ active: false, excludeIds: [], improved: 0, embedded: 0, retries: 0 });
  const fillArtworkRunRef = useRef<(manual: boolean) => void>(() => {});
  const fillArtwork = useMutation({
    mutationFn: async (manual: boolean) => {
      artworkRunRef.current.active = true;
      return {
        ...(await api.improveArtwork({
          limit: 60,
          force: manual,
          excludeIds: artworkRunRef.current.excludeIds,
        })),
        manual,
      };
    },
    onSuccess: (r) => {
      artworkRunRef.current.excludeIds.push(...r.checkedIds);
      artworkRunRef.current.improved += r.improved;
      artworkRunRef.current.embedded += r.embedded;
      if (r.improved > 0) void invalidate();
      // Servidor ocupado con otro trabajo (sincronización o álbumes):
      // se espera y se reintenta en vez de dar la revisión por fallida.
      if (r.busy && artworkRunRef.current.retries < 40) {
        artworkRunRef.current.retries++;
        setTimeout(() => fillArtworkRunRef.current(r.manual), 4000);
        return;
      }
      if (r.pending > 0 && r.checked > 0) {
        artworkRunRef.current.retries = 0;
        setTimeout(() => fillArtworkRunRef.current(r.manual), 400);
        return;
      }
      const improved = artworkRunRef.current.improved;
      const embedded = artworkRunRef.current.embedded;
      artworkRunRef.current = {
        active: false,
        excludeIds: [],
        improved: 0,
        embedded: 0,
        retries: 0,
      };
      // Si alguna se quedó sin portada definitiva (descarga cortada
      // por saturación), se reintenta solo un rato después, unas
      // pocas veces por sesión, sin que tengas que pulsar nada.
      const willRetry =
        r.remaining > 0 && artworkAutoRetriesRef.current < 3;
      if (willRetry) {
        artworkAutoRetriesRef.current++;
        setTimeout(() => {
          artworkAttemptedRef.current.clear();
          fillArtworkRunRef.current(false);
        }, 90_000);
      }
      const remainingNote =
        r.remaining > 0
          ? willRetry
            ? ` Quedan ${r.remaining} por revisar; se sigue intentando solo.`
            : ` Quedan ${r.remaining} por revisar; pulsa «Revisar portadas ahora» para seguir.`
          : "";
      if (improved > 0) {
        setNotice(
          embedded > 0
            ? `Portadas actualizadas: ${embedded} ${embedded === 1 ? "canción usa" : "canciones usan"} ya la portada incrustada en su archivo.${remainingNote}`
            : `Se actualizaron ${improved} ${improved === 1 ? "portada" : "portadas"}.${remainingNote}`,
        );
      } else if (r.manual) {
        setNotice(
          r.remaining > 0
            ? "No se encontró portada para las canciones que quedan sin ella: ni incrustada en el archivo ni en iTunes."
            : "Todas tus canciones ya usan la portada incrustada en su archivo o una buscada porque el archivo no trae.",
        );
      }
    },
    onError: (_e, manual) => {
      // Un corte de red o de tiempo no debe tirar toda la revisión:
      // se reintenta la tanda unas veces conservando lo ya cargado.
      if (artworkRunRef.current.retries < 3) {
        artworkRunRef.current.retries++;
        const wait = 3000 * artworkRunRef.current.retries;
        setTimeout(() => fillArtworkRunRef.current(manual), wait);
        return;
      }
      const improved = artworkRunRef.current.improved;
      artworkRunRef.current = {
        active: false,
        excludeIds: [],
        improved: 0,
        embedded: 0,
        retries: 0,
      };
      if (manual) {
        setNotice(
          improved > 0
            ? `Se cargaron ${improved} ${improved === 1 ? "portada" : "portadas"}, pero la revisión se cortó. Pulsa otra vez para seguir con las que quedan.`
            : "La revisión de portadas se cortó. Comprueba la conexión y pulsa otra vez.",
        );
      }
    },
  });
  const { mutate: fillArtworkMutate, isPending: fillArtworkPending } = fillArtwork;
  fillArtworkRunRef.current = fillArtworkMutate;
  const artworkAttemptedRef = useRef(new Set<number>());
  const artworkAutoRetriesRef = useRef(0);
  useEffect(() => {
    // Espera a que acabe la sincronización automática: ella ya pone
    // la portada incrustada a las canciones nuevas y a las que
    // faltaban, y así no se descarga el mismo archivo dos veces.
    if (!online || fillArtworkPending || syncPending) return;
    if (artworkRunRef.current.active) return;
    const fresh = needsArtworkIds.filter(
      (id) => !artworkAttemptedRef.current.has(id),
    );
    if (fresh.length === 0) return;
    needsArtworkIds.forEach((id) => artworkAttemptedRef.current.add(id));
    fillArtworkMutate(false);
  }, [online, needsArtworkIds, fillArtworkPending, syncPending, fillArtworkMutate]);

  // Álbumes completos y en orden: al abrir se completan solos el álbum y
  // el número de pista donde falten (iTunes); a mano desde Ajustes se
  // reintenta todo y además se leen las etiquetas del propio archivo.
  const incompleteAlbumIds = useMemo(
    () =>
      tracks.filter((t) => !t.album.trim() || !t.trackNumber).map((t) => t.id),
    [tracks],
  );
  const albumRunRef = useRef({ updated: 0, retries: 0, excludeIds: [] as number[] });
  const completeAlbumsRunRef = useRef<(manual: boolean) => void>(() => {});
  const completeAlbumsMut = useMutation({
    mutationFn: async (manual: boolean) => ({
      // También en automático se leen las etiquetas del archivo si
      // iTunes no conoce la canción (de paso queda en la caché del
      // servidor): es lo que completa los álbumes underground.
      ...(await api.completeAlbumInfo({
        limit: 60,
        force: manual,
        allowDownload: true,
        excludeIds: albumRunRef.current.excludeIds,
      })),
      manual,
    }),
    onSuccess: (r) => {
      albumRunRef.current.updated += r.updated;
      albumRunRef.current.excludeIds.push(...r.checkedIds);
      if (r.updated > 0) void invalidate();
      // Ocupado con portadas o sincronización: esperar y reintentar.
      if (r.busy && albumRunRef.current.retries < 40) {
        albumRunRef.current.retries++;
        setTimeout(() => completeAlbumsRunRef.current(r.manual), 5000);
        return;
      }
      // Por tandas con presupuesto de tiempo en el servidor, solo si
      // la tanda avanzó (si iTunes cortó por límite de ritmo, no se
      // insiste en bucle; se reintentará en la próxima apertura).
      if (r.pending > 0 && r.progressed > 0) {
        albumRunRef.current.retries = 0;
        setTimeout(() => completeAlbumsRunRef.current(r.manual), 400);
        return;
      }
      const updated = albumRunRef.current.updated;
      albumRunRef.current = { updated: 0, retries: 0, excludeIds: [] };
      if (updated > 0) {
        setNotice(
          r.remaining > 0
            ? `Álbumes completados en ${updated} ${updated === 1 ? "canción" : "canciones"}. Quedan ${r.remaining} sin datos completos.`
            : `Álbumes completos: ${updated} ${updated === 1 ? "canción actualizada" : "canciones actualizadas"}, cada álbum en su orden.`,
        );
      } else if (r.manual) {
        setNotice(
          r.remaining > 0
            ? `No se encontraron datos nuevos. Quedan ${r.remaining} ${r.remaining === 1 ? "canción" : "canciones"} sin álbum o sin número de pista: puedes corregirlas a mano desde su menú «…».`
            : "Todos tus álbumes ya están completos y en orden.",
        );
      }
    },
    onError: (_e, manual) => {
      if (albumRunRef.current.retries < 3) {
        albumRunRef.current.retries++;
        setTimeout(
          () => completeAlbumsRunRef.current(manual),
          3000 * albumRunRef.current.retries,
        );
        return;
      }
      albumRunRef.current = { updated: 0, retries: 0, excludeIds: [] };
      if (manual) {
        setNotice("No se pudieron completar los álbumes. Inténtalo de nuevo.");
      }
    },
  });
  const { mutate: completeAlbumsRun, isPending: completeAlbumsPending } =
    completeAlbumsMut;
  completeAlbumsRunRef.current = completeAlbumsRun;
  const albumAttemptRef = useRef<string>("");
  useEffect(() => {
    // Después de la sincronización y de las portadas: lanzar álbumes y
    // portadas a la vez saturaba Telegram e iTunes y todo fallaba.
    if (
      !online ||
      incompleteAlbumIds.length === 0 ||
      completeAlbumsPending ||
      syncPending ||
      fillArtworkPending ||
      artworkRunRef.current.active
    ) {
      return;
    }
    const signature = incompleteAlbumIds.join(",");
    if (albumAttemptRef.current === signature) return;
    albumAttemptRef.current = signature;
    completeAlbumsRun(false);
  }, [
    online,
    incompleteAlbumIds,
    completeAlbumsPending,
    syncPending,
    fillArtworkPending,
    completeAlbumsRun,
  ]);

  const favorite = useMutation({
    mutationFn: (trackId: number) => api.toggleFavorite({ trackId }),
    onSuccess: () => void invalidate(),
    onError: () => setNotice("No se pudo cambiar el favorito."),
  });

  const toggleDownload = useCallback(
    async (track: Track) => {
      if (downloadedIds.has(track.id)) {
        await offlineDelete(track.id);
        await refreshOffline();
        setNotice(`Descarga eliminada: ${track.title}`);
        return;
      }
      const local = await offlineGet(track.id);
      if (!local && !online) {
        setNotice("Sin conexión no se puede descargar. Vuelve a intentarlo con red.");
        return;
      }
      setDownloadingId(track.id);
      try {
        // Si la canción se está reproduciendo o precargando, se reutiliza
        // esa misma descarga en vez de bajar el archivo otra vez.
        const blob = local ? local.blob : await fetchRemoteBlob(track);
        await offlinePut({
          id: track.id,
          kind: "download",
          blob,
          size: blob.size,
          at: Date.now(),
        });
        await refreshOffline();
        // Portada y letra también quedan en el iPhone, antes de dar
        // la descarga por terminada: si sales sin conexión justo
        // después, la letra ya está guardada.
        const lyricsStatus = await ensureOfflineExtras(track, {
          lyrics: true,
        });
        setNotice(
          lyricsStatus === "saved" || lyricsStatus === "already"
            ? `Descargada con su letra para escuchar sin conexión: ${track.title}`
            : lyricsStatus === "not-found"
              ? `Descargada sin conexión: ${track.title}. Su letra no aparece en LRCLIB.`
              : `Descargada sin conexión: ${track.title}. La letra se seguirá buscando sola con red.`,
        );
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "La descarga falló.");
      } finally {
        setDownloadingId(null);
      }
    },
    [downloadedIds, refreshOffline, fetchRemoteBlob, online, ensureOfflineExtras],
  );

  // ---- descarga de un álbum, lista o artista entero, con progreso ----
  const [bulkDownload, setBulkDownload] = useState<{
    label: string;
    total: number;
    done: number;
    failed: number;
    currentTitle: string;
  } | null>(null);
  const bulkCancelRef = useRef(false);
  const [confirmRemoveDownloads, setConfirmRemoveDownloads] = useState<{
    label: string;
    list: Track[];
  } | null>(null);

  const downloadMany = useCallback(
    async (list: Track[], label: string) => {
      const targets = list.filter((t) => !t.tooLarge);
      const skipped = list.length - targets.length;
      if (targets.length === 0) {
        setNotice("No hay canciones descargables ahí.");
        return;
      }
      if (!online) {
        setNotice("Sin conexión no se puede descargar. Vuelve a intentarlo con red.");
        return;
      }
      bulkCancelRef.current = false;
      let done = 0;
      let failed = skipped;
      let lyricsSaved = 0;
      setBulkDownload({
        label,
        total: targets.length,
        done: 0,
        failed,
        currentTitle: "",
      });
      let idx = 0;
      const workers = Array.from(
        { length: Math.min(2, targets.length) },
        async () => {
          while (!bulkCancelRef.current && idx < targets.length) {
            const track = targets[idx++];
            if (!track) break;
            setBulkDownload((prev) =>
              prev ? { ...prev, currentTitle: track.title } : prev,
            );
            try {
              const local = await offlineGet(track.id);
              if (local?.kind !== "download") {
                const blob = local ? local.blob : await fetchRemoteBlob(track);
                await offlinePut({
                  id: track.id,
                  kind: "download",
                  blob,
                  size: blob.size,
                  at: Date.now(),
                });
              }
              const lyricsStatus = await ensureOfflineExtras(track, {
                lyrics: true,
              });
              if (lyricsStatus === "saved" || lyricsStatus === "already") {
                lyricsSaved++;
              }
              done++;
            } catch {
              failed++;
            }
            setBulkDownload((prev) =>
              prev ? { ...prev, done, failed } : prev,
            );
            await refreshOffline();
          }
        },
      );
      await Promise.all(workers);
      const cancelled = bulkCancelRef.current;
      setBulkDownload(null);
      await refreshOffline();
      if (cancelled) {
        setNotice(
          `Descarga cancelada: ${done} de ${targets.length} canciones de ${label} quedaron guardadas.`,
        );
      } else if (failed > 0) {
        setNotice(
          `${label}: ${done} de ${targets.length} canciones descargadas. ${failed} no se pudieron descargar.`,
        );
      } else {
        setNotice(
          `${label} descargado: ${done} canciones listas sin conexión, ${lyricsSaved} con su letra guardada.`,
        );
      }
    },
    [online, fetchRemoteBlob, ensureOfflineExtras, refreshOffline],
  );

  const removeDownloads = useCallback(
    async (list: Track[], label: string) => {
      let removed = 0;
      for (const track of list) {
        if (downloadedIds.has(track.id)) {
          await offlineDelete(track.id);
          removed++;
        }
      }
      await refreshOffline();
      setNotice(
        removed > 0
          ? `Descargas de ${label} eliminadas (${removed}). Las canciones siguen en tu biblioteca.`
          : `No había descargas de ${label} en este iPhone.`,
      );
    },
    [downloadedIds, refreshOffline],
  );

  // ---- hojas y formularios ----
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const [editTrack, setEditTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Track | null>(null);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Todos los artistas acreditados: «Delaossa & Quevedo» suma la
  // canción a Delaossa y a Quevedo, y quien solo aparece en featuring
  // también tiene su ficha. Se guarda qué canciones son suyas como
  // principal y cuáles en colaboración para mostrarlas por separado.
  const artists = useMemo(() => {
    const map = new Map<
      string,
      { name: string; list: Track[]; primaryList: Track[]; featList: Track[] }
    >();
    for (const t of tracks) {
      const credited = creditedArtistNames(t.artist, t.title);
      const names = credited.length > 0 ? credited : ["Artista desconocido"];
      names.forEach((creditedName, index) => {
        const key = normKey(creditedName);
        const entry =
          map.get(key) ??
          { name: creditedName, list: [], primaryList: [], featList: [] };
        entry.list.push(t);
        if (index === 0) entry.primaryList.push(t);
        else entry.featList.push(t);
        map.set(key, entry);
      });
    }
    const byAlbum = (a: Track, b: Track) =>
      a.album.localeCompare(b.album, "es") || albumOrder(a, b);
    return [...map.values()]
      .map(({ name, list, primaryList, featList }) => ({
        name,
        list: [...list].sort(byAlbum),
        primaryList: [...primaryList].sort(byAlbum),
        featList: [...featList].sort(byAlbum),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [tracks]);
  const featOnlyArtists = useMemo(
    () => artists.filter((a) => a.primaryList.length === 0).length,
    [artists],
  );
  // Con los de featuring la lista se dobla: buscador sin acentos y
  // filtro por principales o solo en colaboración.
  const visibleArtists = useMemo(() => {
    const terms = normKey(artistSearch).split(" ").filter(Boolean);
    return artists.filter((artist) => {
      if (artistFilter === "principales" && artist.primaryList.length === 0)
        return false;
      if (artistFilter === "colaboraciones" && artist.primaryList.length > 0)
        return false;
      if (terms.length === 0) return true;
      const haystack = normKey(
        `${artist.name} ${profileFor(artist.name)?.genre ?? ""}`,
      );
      return terms.every((term) => haystack.includes(term));
    });
  }, [artists, artistSearch, artistFilter, profileFor]);

  const albums = useMemo(() => {
    const map = new Map<string, { name: string; artist: string; list: Track[] }>();
    for (const t of tracks) {
      if (!t.album.trim()) continue;
      const artist = primaryArtistName(t.artist) || t.artist;
      const key = `${normKey(t.album)}||${normKey(artist)}`;
      const entry = map.get(key) ?? { name: t.album, artist, list: [] };
      entry.list.push(t);
      map.set(key, entry);
    }
    return [...map.values()]
      .map((album) => ({ ...album, list: [...album.list].sort(albumOrder) }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [tracks]);


  // ---- artistas: foto original y ficha ----
  // Al abrir, los artistas sin ficha comprobada se buscan solos por
  // tandas (después de sincronizar, portadas y álbumes, para no
  // saturar las fuentes), empezando por los más escuchados. El
  // progreso se ve en Artistas y en Ajustes.
  const [artistProgress, setArtistProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const artistRunRef = useRef<{
    active: boolean;
    excludeNames: string[];
    done: number;
    updated: number;
    retries: number;
    manual: boolean;
    force: boolean;
  }>({
    active: false,
    excludeNames: [],
    done: 0,
    updated: 0,
    retries: 0,
    manual: false,
    force: false,
  });
  const enrichArtistsRunRef = useRef<(manual: boolean, force: boolean) => void>(
    () => {},
  );
  const enrichArtistsMut = useMutation({
    mutationFn: async (opts: { manual: boolean; force: boolean }) => ({
      ...(await api.enrichArtists({
        limit: 40,
        force: opts.force,
        excludeNames: artistRunRef.current.excludeNames,
      })),
      manual: opts.manual,
      force: opts.force,
    }),
    onSuccess: (r) => {
      artistRunRef.current.excludeNames.push(...r.checkedNames);
      artistRunRef.current.done += r.checked;
      artistRunRef.current.updated += r.updated;
      if (r.updated > 0) void invalidate();
      const done = artistRunRef.current.done;
      setArtistProgress({ done, total: done + r.pending });
      // Servidor ocupado con otro trabajo (sincronización, portadas o
      // álbumes): se espera y se reintenta.
      if (r.busy && artistRunRef.current.retries < 40) {
        artistRunRef.current.retries++;
        setTimeout(
          () => enrichArtistsRunRef.current(r.manual, r.force),
          5000,
        );
        return;
      }
      if (r.pending > 0 && r.checked > 0) {
        artistRunRef.current.retries = 0;
        setTimeout(
          () => enrichArtistsRunRef.current(r.manual, r.force),
          400,
        );
        return;
      }
      const updated = artistRunRef.current.updated;
      const manual = artistRunRef.current.manual;
      artistRunRef.current = {
        active: false,
        excludeNames: [],
        done: 0,
        updated: 0,
        retries: 0,
        manual: false,
        force: false,
      };
      setArtistProgress(null);
      if (updated > 0 || manual) {
        setNotice(
          r.remaining > 0
            ? `Fotos de artista: ${r.photosTotal} de ${r.total} ya tienen su foto oficial de Apple Music. Los ${r.remaining} que quedan no tienen foto allí; puedes subirla desde su ficha.`
            : `Todos tus artistas (${r.total}) ya tienen su foto oficial y su ficha de Apple Music.`,
        );
      }
    },
    onError: (_e, opts) => {
      if (artistRunRef.current.retries < 3) {
        artistRunRef.current.retries++;
        const wait = 3000 * artistRunRef.current.retries;
        setTimeout(
          () => enrichArtistsRunRef.current(opts.manual, opts.force),
          wait,
        );
        return;
      }
      artistRunRef.current = {
        active: false,
        excludeNames: [],
        done: 0,
        updated: 0,
        retries: 0,
        manual: false,
        force: false,
      };
      setArtistProgress(null);
      if (opts.manual) {
        setNotice(
          "La búsqueda de fotos de artista se cortó. Comprueba la conexión y pulsa otra vez.",
        );
      }
    },
  });
  const { mutate: enrichArtistsMutate, isPending: enrichArtistsPending } =
    enrichArtistsMut;
  const startArtistRun = useCallback(
    (manual: boolean, force: boolean) => {
      if (!artistRunRef.current.active) {
        artistRunRef.current = {
          active: true,
          excludeNames: [],
          done: 0,
          updated: 0,
          retries: 0,
          manual,
          force,
        };
        setArtistProgress({ done: 0, total: 0 });
      }
      enrichArtistsMutate({ manual, force });
    },
    [enrichArtistsMutate],
  );
  enrichArtistsRunRef.current = startArtistRun;

  const pendingArtistNames = useMemo(() => {
    // Con foto (o quitada a mano) se revisa cada 180 días; sin foto
    // cada 14, porque Apple añade fotos de perfil a menudo.
    return artists
      .filter((a) => a.name !== "Artista desconocido")
      .filter((a) => {
        const profile = profileFor(a.name);
        if (!profile?.profileCheckedAt) return true;
        const settled =
          Boolean(profile.photoUrl) || profile.photoSource === "hidden";
        const maxAge = (settled ? 180 : 14) * 24 * 3600 * 1000;
        return Date.now() - new Date(profile.profileCheckedAt).getTime() > maxAge;
      })
      .map((a) => a.name);
  }, [artists, profileFor]);
  const artistAttemptRef = useRef<string>("");
  useEffect(() => {
    // Después de la sincronización, las portadas y los álbumes: todo a
    // la vez saturaba las fuentes y fallaba en bloque.
    if (
      !online ||
      pendingArtistNames.length === 0 ||
      enrichArtistsPending ||
      syncPending ||
      fillArtworkPending ||
      completeAlbumsPending ||
      artworkRunRef.current.active ||
      artistRunRef.current.active
    ) {
      return;
    }
    const signature = pendingArtistNames.join("|");
    if (artistAttemptRef.current === signature) return;
    artistAttemptRef.current = signature;
    startArtistRun(false, false);
  }, [
    online,
    pendingArtistNames,
    enrichArtistsPending,
    syncPending,
    fillArtworkPending,
    completeAlbumsPending,
    startArtistRun,
  ]);

  const artistsWithPhoto = useMemo(
    () =>
      artists.filter((a) => profileFor(a.name)?.photoUrl).length,
    [artists, profileFor],
  );
  const artistsWithBio = useMemo(
    () =>
      artists.filter((a) => profileFor(a.name)?.bio).length,
    [artists, profileFor],
  );

  // Foto subida a mano: se reduce a 1200 px en el propio iPhone (así
  // una foto HEIC de la galería se convierte a JPG y no pesa megas) y
  // esa foto manda siempre sobre la buscada.
  const artistPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const artistPhotoTargetRef = useRef<string>("");
  const [artistPhotoBusy, setArtistPhotoBusy] = useState(false);
  const handleArtistPhotoFile = useCallback(
    async (file: File | null) => {
      const artist = artistPhotoTargetRef.current;
      if (!file || !artist) return;
      if (!online) {
        setNotice("Sin conexión no se puede guardar la foto. Vuelve a intentarlo con red.");
        return;
      }
      setArtistPhotoBusy(true);
      try {
        let upload: File = file;
        try {
          const url = URL.createObjectURL(file);
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("No se pudo leer la foto."));
            img.src = url;
          });
          const scale = Math.min(
            1,
            1200 / Math.max(img.naturalWidth, img.naturalHeight),
          );
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const context = canvas.getContext("2d");
          if (!context) throw new Error("No se pudo preparar la foto.");
          context.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", 0.88),
          );
          if (blob) {
            upload = new File([blob], "foto-artista.jpg", {
              type: "image/jpeg",
            });
          }
        } catch {
          // Si el navegador no puede convertirla, se sube tal cual y el
          // servidor valida que sea JPG, PNG o WebP.
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            throw new Error(
              "Esa foto no se pudo convertir. Elige una JPG o PNG de tu galería.",
            );
          }
        }
        const { dataBase64, mimeType } = await fileToBase64(upload);
        await api.setArtistPhoto({
          artist,
          mimeType: mimeType || upload.type || "image/jpeg",
          dataBase64,
        });
        await invalidate();
        setNotice(
          `Foto de ${artist} guardada: será la que se vea siempre, también sin conexión.`,
        );
      } catch (e) {
        setNotice(
          e instanceof Error ? e.message : "No se pudo guardar la foto.",
        );
      } finally {
        setArtistPhotoBusy(false);
      }
    },
    [invalidate, online],
  );

  const removeArtistPhotoMut = useMutation({
    mutationFn: (artist: string) => api.removeArtistPhoto({ artist }),
    onSuccess: async (r, artist) => {
      // La copia del iPhone se borra para que la foto quitada no
      // reaparezca sin conexión.
      const entries = await photoList();
      for (const entry of entries) {
        if (normKey(entry.name) === normKey(artist)) {
          await photoDelete(entry.name);
        }
      }
      await refreshOffline();
      await invalidate();
      setNotice(
        r.searched
          ? r.found
            ? `Foto tuya quitada: ahora se ve la foto oficial de ${artist} en Apple Music.`
            : `Foto tuya quitada. ${artist} no tiene foto en Apple Music; puedes subir otra desde su ficha.`
          : `Foto quitada. ${artist} se verá con la portada de sus canciones hasta que subas una foto o la busques de nuevo.`,
      );
    },
    onError: () => setNotice("No se pudo quitar la foto."),
  });

  const searchArtistProfileMut = useMutation({
    mutationFn: (artist: string) =>
      api.getArtistProfile({ artist, force: true }),
    onSuccess: async (r, artist) => {
      await invalidate();
      if (!r.checked) {
        setNotice(
          "Apple Music no respondió. Comprueba la conexión y vuelve a intentarlo.",
        );
      } else if (r.profile?.photoUrl) {
        setNotice(`Foto oficial y ficha de ${artist} actualizadas desde Apple Music.`);
      } else if (r.found) {
        setNotice(
          `Ficha de ${artist} actualizada, pero Apple Music no tiene foto suya. Puedes subir una desde aquí.`,
        );
      } else {
        setNotice(
          `${artist} no aparece en Apple Music. Puedes subir su foto desde aquí.`,
        );
      }
    },
    onError: () =>
      setNotice("No se pudo buscar la ficha. Comprueba la conexión."),
  });
  const artistProfileBusy =
    artistPhotoBusy ||
    removeArtistPhotoMut.isPending ||
    searchArtistProfileMut.isPending;


  const tracksWithoutAlbum = useMemo(
    () => tracks.filter((t) => !t.album.trim()).length,
    [tracks],
  );
  const tracksWithoutTrackNumber = useMemo(
    () => tracks.filter((t) => t.album.trim() && !t.trackNumber).length,
    [tracks],
  );

  const recentPlayed = useMemo(
    () =>
      tracks
        .filter((t) => t.lastPlayedAt)
        .sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""))
        .slice(0, 6),
    [tracks],
  );
  const favorites = useMemo(() => tracks.filter((t) => t.favorite), [tracks]);
  const recentlyAdded = useMemo(() => tracks.slice(0, 8), [tracks]);
  const mostPlayed = useMemo(
    () =>
      tracks
        .filter((t) => t.playCount > 0)
        .sort(
          (a, b) =>
            b.playCount - a.playCount ||
            (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
        )
        .slice(0, 6),
    [tracks],
  );

  // Listas inteligentes: se hacen solas desde tu biblioteca y se
  // actualizan con ella, sin que tengas que mantenerlas.
  const smartLists = useMemo(() => {
    const byPlays = [...tracks]
      .filter((t) => t.playCount > 0)
      .sort(
        (a, b) =>
          b.playCount - a.playCount ||
          (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
      )
      .slice(0, 50);
    const unheard = tracks
      .filter((t) => t.playCount === 0)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const added = [...tracks]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
    const collaborations = tracks
      .filter((t) => creditedArtistNames(t.artist, t.title).length > 1)
      .sort(
        (a, b) =>
          primaryArtistName(a.artist).localeCompare(
            primaryArtistName(b.artist),
            "es",
          ) || a.title.localeCompare(b.title, "es"),
      );
    return {
      "mas-escuchadas": byPlays,
      "sin-escuchar": unheard,
      anadidas: added,
      colaboraciones: collaborations,
    } satisfies Record<Exclude<SmartListKey, "mix">, Track[]>;
  }, [tracks]);

  // Mix del día: 25 canciones de tu propia biblioteca, el mismo todo
  // el día y distinto mañana. Mezcla lo que más suena y tus
  // favoritas con canciones por descubrir, sin repetir artista más
  // de dos veces para que no sea un álbum disfrazado.
  const todayKey = new Date().toLocaleDateString("sv-SE");
  const dailyMix = useMemo(() => {
    const playable = tracks.filter((t) => !t.tooLarge);
    if (playable.length === 0) return [];
    let seed = 0;
    for (const ch of todayKey) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const shuffled = (list: Track[]) => {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        const tmp = copy[i] as Track;
        copy[i] = copy[j] as Track;
        copy[j] = tmp;
      }
      return copy;
    };
    const loved = shuffled(
      playable.filter((t) => t.favorite || t.playCount > 0),
    ).sort((a, b) => b.playCount - a.playCount);
    const discovery = shuffled(playable.filter((t) => t.playCount === 0));
    const rest = shuffled(playable);
    const target = Math.min(25, playable.length);
    const picked: Track[] = [];
    const pickedIds = new Set<number>();
    const perArtist = new Map<string, number>();
    const take = (pool: Track[], quota: number) => {
      let taken = 0;
      for (const track of pool) {
        if (taken >= quota || picked.length >= target) break;
        if (pickedIds.has(track.id)) continue;
        const artistKey = normKey(primaryArtistName(track.artist));
        if ((perArtist.get(artistKey) ?? 0) >= 2) continue;
        perArtist.set(artistKey, (perArtist.get(artistKey) ?? 0) + 1);
        pickedIds.add(track.id);
        picked.push(track);
        taken++;
      }
    };
    take(loved, Math.ceil(target * 0.4));
    take(discovery, Math.ceil(target * 0.4));
    take(rest, target);
    take(shuffled(playable), target);
    return shuffled(picked);
  }, [tracks, todayKey]);

  // Tu biblioteca en números, solo con datos reales de la app.
  const libraryStats = useMemo(() => {
    const totalSec = tracks.reduce((a, t) => a + t.durationSec, 0);
    const playedTracks = tracks.filter((t) => t.playCount > 0).length;
    const topArtist = [...artists]
      .map((a) => ({
        name: a.name,
        plays: a.list.reduce((sum, t) => sum + t.playCount, 0),
      }))
      .filter((a) => a.plays > 0)
      .sort((a, b) => b.plays - a.plays)[0];
    return {
      totalSec,
      playedTracks,
      exploredPct:
        tracks.length > 0
          ? Math.round((playedTracks / tracks.length) * 100)
          : 0,
      totalPlays: tracks.reduce((a, t) => a + t.playCount, 0),
      topArtist,
    };
  }, [tracks, artists]);

  const libraryList = useMemo(() => {
    let list = [...tracks];
    if (filter === "favoritas") list = list.filter((t) => t.favorite);
    if (filter === "descargadas") list = list.filter((t) => downloadedIds.has(t.id));
    if (filter === "recientes") {
      list = list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      list = list.sort(
        (a, b) =>
          primaryArtistName(a.artist).localeCompare(primaryArtistName(b.artist), "es") ||
          a.title.localeCompare(b.title, "es"),
      );
    }
    // Buscador sin acentos ni mayúsculas: «como estas» encuentra
    // «CÓMO ESTÁS?». Cada palabra escrita debe aparecer.
    const terms = normKey(search).split(" ").filter(Boolean);
    if (terms.length > 0) {
      list = list.filter((t) => {
        const haystack = normKey(`${t.title} ${t.artist} ${t.album}`);
        return terms.every((term) => haystack.includes(term));
      });
    }
    return list;
  }, [tracks, filter, search, downloadedIds]);

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      if (!online) {
        setNotice("Sin conexión no se puede subir música. Vuelve a intentarlo con red.");
        return;
      }
      setUploading(true);
      let ok = 0;
      for (const file of Array.from(files)) {
        try {
          const durationSec = await new Promise<number>((resolve) => {
            const url = URL.createObjectURL(file);
            const probe = new Audio();
            probe.preload = "metadata";
            probe.onloadedmetadata = () => {
              URL.revokeObjectURL(url);
              resolve(Number.isFinite(probe.duration) ? Math.round(probe.duration) : 0);
            };
            probe.onerror = () => {
              URL.revokeObjectURL(url);
              resolve(0);
            };
            probe.src = url;
          });
          const { dataBase64, mimeType } = await fileToBase64(file);
          await api.uploadTrack({
            fileName: file.name,
            mimeType: mimeType || file.type || "audio/mpeg",
            durationSec,
            dataBase64,
          });
          ok++;
        } catch (e) {
          setNotice(
            e instanceof Error ? `${file.name}: ${e.message}` : `No se pudo subir ${file.name}.`,
          );
        }
      }
      setUploading(false);
      await invalidate();
      if (ok > 0) {
        setNotice(ok === 1 ? "Canción añadida a tu biblioteca." : `${ok} canciones añadidas.`);
        setTab("biblioteca");
      }
    },
    [invalidate, online],
  );

  function TrackRow({
    track,
    list,
    showAlbum = true,
    showPlayCount = false,
    positionLabel,
    onRemoveFromPlaylist,
  }: {
    track: Track;
    list: Track[];
    showAlbum?: boolean;
    showPlayCount?: boolean;
    positionLabel?: string;
    onRemoveFromPlaylist?: () => void;
  }) {
    const isCurrent = current?.id === track.id;
    const availableOffline =
      downloadedIds.has(track.id) || cachedIds.has(track.id);
    const unavailable = !online && !availableOffline && !track.tooLarge;
    return (
      <div
        className={`flex items-center gap-3 rounded-2xl px-2 py-2 transition active:bg-[var(--surface-2)] ${
          isCurrent ? "bg-[var(--accent-soft)]" : ""
        } ${unavailable ? "opacity-45" : ""}`}
      >
        <button
          type="button"
          aria-label={`Reproducir ${track.title} de ${track.artist || "artista desconocido"}`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          onClick={() => {
            if (track.tooLarge) {
              setNotice(
                "Este archivo supera los 20 MB que un bot puede entregar. Súbelo a tu canal como MP3 o AAC.",
              );
              return;
            }
            if (isCurrent) togglePlay();
            else playFromList(list, track);
          }}
        >
          {positionLabel !== undefined && (
            <span className="w-6 shrink-0 text-center text-sm font-bold text-[var(--dim)]">
              {positionLabel}
            </span>
          )}
          <span className="relative shrink-0">
            <Artwork track={track} size={52} />
            {isCurrent && isPlaying && (
              <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45">
                <EqBars />
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-base font-semibold ${
                isCurrent ? "text-[var(--accent)]" : "text-[var(--text)]"
              }`}
            >
              {track.title}
            </span>
            <span className="block truncate text-sm text-[var(--dim)]">
              {track.artist || "Artista desconocido"}
              {showAlbum && track.album ? ` · ${track.album}` : ""}
            </span>
            <span className="mt-0.5 flex items-center gap-2 text-xs text-[var(--dim)]">
              {track.durationSec > 0 && <span>{fmtTime(track.durationSec)}</span>}
              {showPlayCount && track.playCount > 0 && (
                <span className="font-semibold text-[var(--accent)]">
                  {track.playCount} {track.playCount === 1 ? "vez" : "veces"}
                </span>
              )}
              {track.favorite && (
                <span className="text-[var(--accent)]">
                  <HeartFilledIcon size={12} />
                </span>
              )}
              {downloadedIds.has(track.id) && (
                <span
                  className="flex items-center text-[var(--accent)]"
                  title="Descargada para escuchar sin conexión"
                >
                  <DownloadIcon size={13} />
                  <span className="sr-only">Descargada sin conexión</span>
                </span>
              )}
              {lyricsFoundIds.has(track.id) && (
                <span
                  className="flex items-center text-[var(--accent)]"
                  title="Letra guardada en este iPhone: funciona sin conexión"
                >
                  <LyricsIcon size={13} />
                  <span className="sr-only">Letra guardada sin conexión</span>
                </span>
              )}
              {track.tooLarge && (
                <span className="font-semibold text-red-500">Supera 20 MB</span>
              )}
            </span>
          </span>
        </button>
        {onRemoveFromPlaylist ? (
          <button
            type="button"
            aria-label={`Quitar ${track.title} de la lista`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--dim)]"
            onClick={onRemoveFromPlaylist}
          >
            <XIcon size={18} />
          </button>
        ) : (
          <button
            type="button"
            aria-label={`Opciones de ${track.title}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--dim)]"
            onClick={() => setMenuTrack(track)}
          >
            <DotsIcon size={20} />
          </button>
        )}
      </div>
    );
  }

  function SectionTitle({
    children,
    action,
  }: {
    children: ReactNode;
    action?: ReactNode;
  }) {
    return (
      <div className="mb-2.5 mt-8 flex items-end justify-between gap-3 px-1">
        <h2 className="display flex items-center gap-2 text-[22px] font-extrabold text-[var(--text)]">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)] shadow-[0_0_0_3px_var(--accent-soft)]"
          />
          {children}
        </h2>
        {action}
      </div>
    );
  }

  function PlayAllButtons({
    list,
    contextLabel,
    downloadLabel,
  }: {
    list: Track[];
    contextLabel?: string;
    downloadLabel?: string;
  }) {
    const playable = list.filter((t) => !t.tooLarge);
    if (playable.length === 0) return null;
    const playableNow = online
      ? playable
      : playable.filter(
          (t) => downloadedIds.has(t.id) || cachedIds.has(t.id),
        );
    const downloadedCount = playable.filter((t) =>
      downloadedIds.has(t.id),
    ).length;
    const allDownloaded = downloadedCount === playable.length;
    const totalBytes = playable.reduce((a, t) => a + t.sizeBytes, 0);
    const bulkHere = bulkDownload?.label === downloadLabel;
    return (
      <div className="mb-3">
        <div className="flex gap-3">
          <button
            type="button"
            aria-label={contextLabel ? `Reproducir ${contextLabel}` : undefined}
            className="display flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-base font-extrabold text-[var(--on-accent)] shadow-[0_4px_0_rgba(0,0,0,0.4)] transition active:translate-y-0.5 active:shadow-none"
            onClick={() => {
              const first = playableNow[0];
              if (first) playFromList(playable, first, false);
              else
                setNotice(
                  "Sin conexión y nada descargado aquí todavía. Descárgalo con red para escucharlo sin conexión.",
                );
            }}
          >
            <PlayIcon size={18} /> Reproducir
          </button>
          <button
            type="button"
            aria-label={contextLabel ? `Aleatorio de ${contextLabel}` : undefined}
            className="display flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--surface-2)] px-5 py-3 text-base font-extrabold text-[var(--accent)] ring-1 ring-[var(--border)] transition active:scale-[0.98]"
            onClick={() => {
              const pick =
                playableNow[Math.floor(Math.random() * playableNow.length)];
              if (pick) playFromList(playable, pick, true);
              else
                setNotice(
                  "Sin conexión y nada descargado aquí todavía. Descárgalo con red para escucharlo sin conexión.",
                );
            }}
          >
            <ShuffleIcon size={18} /> Aleatorio
          </button>
        </div>
        {downloadLabel && (
          <button
            type="button"
            aria-label={
              allDownloaded
                ? `Eliminar las descargas de ${downloadLabel}`
                : `Descargar ${downloadLabel} para escuchar sin conexión`
            }
            className={`mx-auto mt-1 flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition active:scale-[0.98] disabled:opacity-50 ${
              allDownloaded ? "text-[var(--accent)]" : "text-[var(--accent)]"
            }`}
            disabled={Boolean(bulkDownload) || (!online && !allDownloaded)}
            onClick={() => {
              if (allDownloaded) {
                setConfirmRemoveDownloads({ label: downloadLabel, list: playable });
              } else {
                void downloadMany(playable, downloadLabel);
              }
            }}
          >
            {bulkHere && bulkDownload ? (
              <>
                <span className="spin-slow">
                  <DiscIcon size={16} />
                </span>
                Descargando {bulkDownload.done + bulkDownload.failed} de{" "}
                {bulkDownload.total}…
              </>
            ) : allDownloaded ? (
              <>
                <CheckIcon size={16} /> Descargado sin conexión
              </>
            ) : (
              <>
                <DownloadIcon size={16} />
                {downloadedCount > 0
                  ? `Descargar el resto (${downloadedCount} de ${playable.length})`
                  : `Descargar sin conexión`}
                {totalBytes > 0 && downloadedCount === 0
                  ? ` · ${fmtBytes(totalBytes)}`
                  : ""}
              </>
            )}
          </button>
        )}
      </div>
    );
  }

  const disconnect = useMutation({
    mutationFn: () => api.disconnectBot({}),
    onSuccess: () => {
      setNotice("Bot desconectado. Tu biblioteca se conserva.");
      void invalidate();
    },
    onError: () => setNotice("No se pudo desconectar."),
  });

  const deleteTrackMut = useMutation({
    mutationFn: (trackId: number) => api.deleteTrack({ trackId }),
    onSuccess: async (_r, trackId) => {
      await offlineDelete(trackId);
      await artworkDelete(trackId);
      await lyricsDelete(trackId);
      await refreshOffline();
      setConfirmDelete(null);
      setNotice("Canción eliminada de la biblioteca. El archivo sigue en tu Telegram.");
      void invalidate();
    },
    onError: () => setNotice("No se pudo eliminar."),
  });

  const refreshArtworkMut = useMutation({
    mutationFn: (trackId: number) => api.refreshArtwork({ trackId }),
    onSuccess: () => {
      setNotice("Portada actualizada.");
      void invalidate();
    },
    onError: (e) =>
      setNotice(e instanceof Error ? e.message : "No se encontró portada."),
  });

  const deletePlaylistMut = useMutation({
    mutationFn: (playlistId: number) => api.deletePlaylist({ playlistId }),
    onSuccess: () => {
      setPlaylistDetail(null);
      setNotice("Lista eliminada. Las canciones se conservan.");
      void invalidate();
    },
    onError: () => setNotice("No se pudo eliminar la lista."),
  });

  const removeFromPlaylistMut = useMutation({
    mutationFn: (args: { playlistId: number; trackId: number }) =>
      api.removeFromPlaylist(args),
    onSuccess: () => void invalidate(),
    onError: () => setNotice("No se pudo quitar de la lista."),
  });

  const lyrics = useQuery({
    queryKey: ["lyrics", current?.id ?? 0],
    // "always": sin conexión la consulta tiene que ejecutarse igual
    // para leer la letra guardada en el iPhone; con el modo por
    // defecto se quedaba pausada y el panel giraba para siempre.
    networkMode: "always",
    retry: false,
    queryFn: async () => {
      const trackId = current?.id ?? 0;
      const local = await lyricsGet(trackId);
      if (local?.found) {
        return {
          synced: local.synced,
          plain: local.plain,
          found: true,
          fromDevice: true,
        };
      }
      if (!online) {
        return {
          synced: null,
          plain: null,
          found: false,
          fromDevice: Boolean(local),
        };
      }
      try {
        const result = await api.getLyrics({ trackId, force: false });
        if (result.found || result.checked) {
          await lyricsPut({
            id: trackId,
            synced: result.synced,
            plain: result.plain,
            found: result.found,
            at: Date.now(),
          });
          void refreshOffline();
        }
        return { ...result, fromDevice: false };
      } catch (e) {
        if (local) {
          return {
            synced: local.synced,
            plain: local.plain,
            found: local.found,
            fromDevice: true,
          };
        }
        throw e;
      }
    },
    enabled: Boolean(current && playerOpen && playerPanel === "lyrics"),
  });

  // Al sonar una canción con red, su letra se guarda sola en el
  // iPhone (aunque no abras el panel): si luego la descargas o te
  // quedas sin conexión, ya está.
  const currentLyricsPrefetchRef = useRef(new Set<number>());
  useEffect(() => {
    if (!online || !current || current.tooLarge) return;
    if (lyricsIds.has(current.id)) return;
    if (currentLyricsPrefetchRef.current.has(current.id)) return;
    currentLyricsPrefetchRef.current.add(current.id);
    void ensureOfflineExtras(current, { lyrics: true }).then((status) => {
      if (status === "failed") {
        currentLyricsPrefetchRef.current.delete(current.id);
      }
    });
  }, [online, current, lyricsIds, ensureOfflineExtras]);
  const retryLyrics = useMutation({
    mutationFn: (trackId: number) => api.getLyrics({ trackId, force: true }),
    onSuccess: (data, trackId) => {
      queryClient.setQueryData(["lyrics", trackId], {
        ...data,
        fromDevice: false,
      });
      if (data.found || data.checked) {
        void lyricsPut({
          id: trackId,
          synced: data.synced,
          plain: data.plain,
          found: data.found,
          at: Date.now(),
        }).then(refreshOffline);
      }
      if (!data.found) {
        setNotice("Sigue sin aparecer la letra en LRCLIB para esta canción.");
      }
    },
    onError: () => setNotice("No se pudo buscar la letra. Revisa tu conexión."),
  });
  const lyricLines = useMemo(
    () => (lyrics.data?.synced ? parseLrc(lyrics.data.synced) : []),
    [lyrics.data],
  );
  const activeLyric = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < lyricLines.length; i++) {
      if ((lyricLines[i]?.time ?? Infinity) <= currentTime + 0.15) idx = i;
      else break;
    }
    return idx;
  }, [lyricLines, currentTime]);
  const lyricsBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (playerPanel !== "lyrics" || activeLyric < 0) return;
    const box = lyricsBoxRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-lyric="${activeLyric}"]`);
    if (box && el) {
      box.scrollTo({
        top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2,
        behavior: "smooth",
      });
    }
  }, [activeLyric, playerPanel]);

  const currentArtworkSrc = useArtworkSrc(
    current ?? { id: -1, artworkUrl: null },
  );
  const connected = data?.connected ?? false;
  const detailArtist = artistDetail
    ? artists.find((a) => a.name === artistDetail)
    : undefined;
  const detailAlbum = albumDetail
    ? albums.find((a) => `${a.name}||${a.artist}` === albumDetail)
    : undefined;
  const detailPlaylist =
    playlistDetail !== null
      ? playlists.find((p) => p.id === playlistDetail)
      : undefined;
  const smartListMeta: Record<
    SmartListKey,
    { name: string; description: string; list: Track[] }
  > = {
    mix: {
      name: "Mix del día",
      description:
        "25 canciones de tu biblioteca para hoy: lo que más suena, tus favoritas y alguna por descubrir. Mañana, otro mix.",
      list: dailyMix,
    },
    "mas-escuchadas": {
      name: "Más escuchadas",
      description: "Tus canciones con más reproducciones, en orden.",
      list: smartLists["mas-escuchadas"],
    },
    "sin-escuchar": {
      name: "Sin escuchar",
      description:
        "Todavía no han sonado en la app. Perfectas para descubrir lo que ya tienes.",
      list: smartLists["sin-escuchar"],
    },
    anadidas: {
      name: "Añadidas hace poco",
      description: "Las 50 últimas canciones en entrar en tu biblioteca.",
      list: smartLists.anadidas,
    },
    colaboraciones: {
      name: "Colaboraciones",
      description:
        "Canciones con más de un artista acreditado: featuring, dúos y remixes compartidos.",
      list: smartLists.colaboraciones,
    },
  };
  const detailSmart = smartDetail ? smartListMeta[smartDetail] : undefined;
  const inDetail = Boolean(
    detailArtist || detailAlbum || detailPlaylist || detailSmart,
  );
  // Abrir la ficha de un artista acreditado desde cualquier sitio
  // (menú de canción, reproductor, colaboraciones…).
  const openArtist = (creditedName: string) => {
    const target = artists.find(
      (a) => normKey(a.name) === normKey(creditedName),
    );
    if (!target) return;
    setAlbumDetail(null);
    setPlaylistDetail(null);
    setSmartDetail(null);
    setArtistDetail(target.name);
    window.scrollTo({ top: 0 });
  };

  const albumGrid = (list: typeof albums) => (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {list.map((album) => {
        const cover = album.list.find((t) => t.artworkUrl) ?? album.list[0];
        if (!cover) return null;
        return (
          <button
            key={`${album.name}||${album.artist}`}
            type="button"
            aria-label={`Abrir álbum ${album.name} de ${album.artist}`}
            className="text-left transition active:scale-[0.97]"
            onClick={() => setAlbumDetail(`${album.name}||${album.artist}`)}
          >
            <Artwork track={cover} size={160} rounded="rounded-2xl" fluid />
            <span className="mt-2 block truncate text-[15px] font-semibold text-[var(--text)]">
              {album.name}
            </span>
            <span className="block truncate text-sm text-[var(--dim)]">
              {album.artist || "Artista desconocido"} · {album.list.length}{" "}
              {album.list.length === 1 ? "canción" : "canciones"}
              {album.list.every((t) => downloadedIds.has(t.id)) && (
                <span className="font-semibold text-[var(--accent)]">
                  {" "}
                  · sin conexión
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );

  // Carrusel horizontal de álbumes con portadas grandes (Inicio).
  const albumCarousel = (list: typeof albums) => (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1">
      {list.map((album) => {
        const cover = album.list.find((t) => t.artworkUrl) ?? album.list[0];
        if (!cover) return null;
        return (
          <button
            key={`${album.name}||${album.artist}`}
            type="button"
            aria-label={`Abrir álbum ${album.name} de ${album.artist}`}
            className="w-[156px] shrink-0 snap-start text-left transition active:scale-[0.97]"
            onClick={() => setAlbumDetail(`${album.name}||${album.artist}`)}
          >
            <Artwork track={cover} size={156} rounded="rounded-xl" fluid />
            <span className="mt-2 block truncate text-[15px] font-semibold text-[var(--text)]">
              {album.name}
            </span>
            <span className="block truncate text-sm text-[var(--dim)]">
              {album.artist || "Artista desconocido"}
            </span>
          </button>
        );
      })}
    </div>
  );

  // Carrusel horizontal de canciones con portadas grandes (Inicio).
  const trackCarousel = (list: Track[]) => (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1">
      {list.map((track) => {
        const isCurrent = current?.id === track.id;
        const unavailable =
          !online &&
          !downloadedIds.has(track.id) &&
          !cachedIds.has(track.id) &&
          !track.tooLarge;
        return (
          <button
            key={track.id}
            type="button"
            aria-label={`Reproducir ${track.title} de ${track.artist || "artista desconocido"}`}
            className={`w-[132px] shrink-0 snap-start text-left transition active:scale-[0.97] ${
              unavailable ? "opacity-45" : ""
            }`}
            onClick={() => {
              if (track.tooLarge) {
                setNotice(
                  "Este archivo supera los 20 MB que un bot puede entregar. Súbelo a tu canal como MP3 o AAC.",
                );
                return;
              }
              if (isCurrent) togglePlay();
              else playFromList(list, track);
            }}
          >
            <span className="relative block">
              <Artwork track={track} size={132} rounded="rounded-xl" fluid />
              {isCurrent && isPlaying && (
                <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45">
                  <EqBars />
                </span>
              )}
            </span>
            <span
              className={`mt-2 block truncate text-[15px] font-semibold ${
                isCurrent ? "text-[var(--accent)]" : "text-[var(--text)]"
              }`}
            >
              {track.title}
            </span>
            <span className="block truncate text-sm text-[var(--dim)]">
              {track.artist || "Artista desconocido"}
            </span>
          </button>
        );
      })}
    </div>
  );

  // «Seguir escuchando»: la sesión restaurada o lo último que sonó.
  const continueTrack = current ?? recentPlayed[0];

  return (
    <LocalImagesContext.Provider
      value={{
        artworkUrls,
        artworkSources,
        photoUrls,
        photoSources,
        online,
        cachePhoto,
      }}
    >
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => next(true)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.flac,.wav"
        multiple
        className="hidden"
        aria-label="Subir archivos de audio"
        onChange={(e) => {
          void handleUpload(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={artistPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Subir foto del artista"
        onChange={(e) => {
          void handleArtistPhotoFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />

      <main
        className={`mx-auto w-full max-w-2xl px-4 ${current ? "pb-60" : "pb-36"}`}
      >
        {state.isPending && !data && (
          <div className="pt-5" role="status" aria-label="Cargando tu biblioteca">
            <div className="skeleton h-10 w-44 rounded-xl" />
            <div className="skeleton mt-2.5 h-4 w-56 rounded-md" />
            <div className="skeleton mt-6 h-[104px] rounded-3xl" />
            <div className="skeleton mt-8 h-6 w-32 rounded-md" />
            <div className="mt-3 flex gap-4 overflow-hidden">
              {[0, 1, 2].map((i) => (
                <div key={i} className="w-[156px] shrink-0">
                  <div className="skeleton aspect-square rounded-xl" />
                  <div className="skeleton mt-2 h-4 w-3/4 rounded-md" />
                  <div className="skeleton mt-1.5 h-3.5 w-1/2 rounded-md" />
                </div>
              ))}
            </div>
            <div className="skeleton mt-8 h-6 w-40 rounded-md" />
            <div className="mt-3 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="skeleton h-[52px] w-[52px] shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="skeleton h-4 w-2/3 rounded-md" />
                    <div className="skeleton mt-1.5 h-3.5 w-1/3 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {state.isError && !data && (
          <div className="py-24 text-center">
            <p className="text-lg font-bold">No se pudo cargar la biblioteca</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Comprueba tu conexión y vuelve a intentarlo.
            </p>
            <button
              type="button"
              className={`${primaryBtn} mx-auto mt-5`}
              onClick={() => void state.refetch()}
            >
              <RefreshIcon size={18} /> Reintentar
            </button>
          </div>
        )}

        {data && (!online || usingSnapshot) && (
          <div
            role="status"
            title={`Estás viendo tu biblioteca guardada en este iPhone${snapshot ? ` (${new Date(snapshot.at).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})` : ""}. Suena lo descargado y lo que tengas en caché, con sus portadas y letras.`}
            className="mt-4 flex items-center gap-2 rounded-full bg-[var(--surface)] px-3.5 py-2 ring-1 ring-[var(--border)]/70"
          >
            <span className="shrink-0 text-[var(--amber)]">
              <WifiOffIcon size={16} />
            </span>
            <p className="min-w-0 truncate text-sm text-[var(--dim)]">
              <span className="font-bold text-[var(--text)]">
                {online ? "Sin conexión con el servidor" : "Sin conexión"}
              </span>
              {online ? "" : " · suena lo descargado"}
            </p>
          </div>
        )}

        {data && inDetail && (
          <div className="view-in pt-4">
            <button
              type="button"
              aria-label="Volver"
              className="mb-2 flex items-center gap-1 text-base font-bold text-[var(--accent)]"
              onClick={() => {
                setArtistDetail(null);
                setAlbumDetail(null);
                setPlaylistDetail(null);
                setSmartDetail(null);
              }}
            >
              <ChevronLeftIcon size={20} /> Volver
            </button>

            {detailArtist &&
              (() => {
                const profile = profileFor(detailArtist.name);
                const list = detailArtist.list;
                const albumNames = new Set(
                  list.map((t) => normKey(t.album)).filter(Boolean),
                );
                const totalSec = list.reduce((a, t) => a + t.durationSec, 0);
                const totalMin = Math.round(totalSec / 60);
                const listeningTime =
                  totalSec <= 0
                    ? "—"
                    : totalMin >= 60
                      ? `${Math.floor(totalMin / 60)} h ${totalMin % 60} min`
                      : `${totalMin} min`;
                const stats: Array<[string, string]> = [
                  ["Canciones", String(list.length)],
                  ["Álbumes", String(albumNames.size)],
                  ["De música", listeningTime],
                  [
                    "Reproducciones",
                    String(list.reduce((a, t) => a + t.playCount, 0)),
                  ],
                  ["Favoritas", String(list.filter((t) => t.favorite).length)],
                  [
                    "Descargadas",
                    String(list.filter((t) => downloadedIds.has(t.id)).length),
                  ],
                ];
                const topPlayed = list
                  .filter((t) => t.playCount > 0)
                  .sort(
                    (a, b) =>
                      b.playCount - a.playCount ||
                      (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
                  )
                  .slice(0, 5);
                // Colaboraciones dentro de tu biblioteca: los otros
                // nombres que aparecen junto a este artista.
                const collabCounts = new Map<string, { name: string; count: number }>();
                for (const t of list) {
                  for (const part of creditedArtistNames(t.artist, t.title)) {
                    if (normKey(part) === normKey(detailArtist.name)) continue;
                    const key = normKey(part);
                    const entry = collabCounts.get(key) ?? { name: part, count: 0 };
                    entry.count++;
                    collabCounts.set(key, entry);
                  }
                }
                const collaborations = [...collabCounts.values()]
                  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"))
                  .slice(0, 8);
                const isUnknown = detailArtist.name === "Artista desconocido";
                return (
                  <>
                    <ArtistHeader
                      name={detailArtist.name}
                      tracks={list}
                      profile={profile}
                      subtitle={
                        detailArtist.featList.length > 0
                          ? detailArtist.primaryList.length > 0
                            ? `${detailArtist.primaryList.length} suyas · ${detailArtist.featList.length} en colaboración`
                            : `En ${detailArtist.featList.length} ${detailArtist.featList.length === 1 ? "canción" : "canciones"} en colaboración`
                          : undefined
                      }
                    />
                    <PlayAllButtons
                      list={list}
                      contextLabel={`a ${detailArtist.name}`}
                      downloadLabel={`la música de ${detailArtist.name}`}
                    />

                    {!isUnknown && (
                      <>
                        <SectionTitle>Ficha</SectionTitle>
                        <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
                          {profile?.bio ? (
                            <p className="text-base leading-relaxed text-[var(--text)]">
                              {profile.bio}
                            </p>
                          ) : (
                            <p className="text-base leading-relaxed text-[var(--dim)]">
                              {profile?.profileCheckedAt
                                ? "Apple Music no tiene biografía de este artista. Su música sí está aquí, que es lo importante."
                                : "Su foto oficial y su ficha se están buscando en Apple Music."}
                            </p>
                          )}
                          {profile?.genre && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-bold text-[var(--accent)]">
                                {profile.genre}
                              </span>
                            </div>
                          )}
                          {(profile?.appleUrl ||
                            profile?.photoSource === "manual") && (
                            <p className="mt-4 text-sm text-[var(--dim)]">
                              {profile?.appleUrl && (
                                <>
                                  Fuente:{" "}
                                  <a
                                    href={profile.appleUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-bold text-[var(--accent)] underline"
                                  >
                                    Apple Music
                                  </a>
                                </>
                              )}
                              {profile?.photoSource === "manual"
                                ? profile.appleUrl
                                  ? " · foto subida por ti"
                                  : "Foto subida por ti"
                                : profile?.photoUrl
                                  ? " · foto oficial del artista"
                                  : ""}
                            </p>
                          )}
                          <div className="mt-5 flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              className={`${ghostBtn} flex-1 px-4 py-2.5 text-[15px]`}
                              disabled={!online || artistProfileBusy}
                              onClick={() => {
                                artistPhotoTargetRef.current = detailArtist.name;
                                artistPhotoInputRef.current?.click();
                              }}
                            >
                              <UploadIcon size={17} />
                              {artistPhotoBusy
                                ? "Guardando foto…"
                                : profile?.photoSource === "manual"
                                  ? "Cambiar mi foto"
                                  : "Subir una foto"}
                            </button>
                            <button
                              type="button"
                              className={`${ghostBtn} flex-1 px-4 py-2.5 text-[15px]`}
                              disabled={!online || artistProfileBusy}
                              onClick={() =>
                                searchArtistProfileMut.mutate(detailArtist.name)
                              }
                            >
                              <span
                                className={
                                  searchArtistProfileMut.isPending
                                    ? "spin-slow"
                                    : ""
                                }
                              >
                                <RefreshIcon size={17} />
                              </span>
                              {searchArtistProfileMut.isPending
                                ? "Buscando…"
                                : profile?.photoUrl
                                  ? "Actualizar ficha"
                                  : "Buscar foto y ficha"}
                            </button>
                          </div>
                          {profile?.photoUrl && (
                            <button
                              type="button"
                              className="mt-3 w-full text-center text-sm font-semibold text-[var(--dim)] underline-offset-2 active:underline disabled:opacity-50"
                              disabled={!online || artistProfileBusy}
                              onClick={() =>
                                removeArtistPhotoMut.mutate(detailArtist.name)
                              }
                            >
                              {profile.photoSource === "manual"
                                ? "Quitar mi foto y buscar la original"
                                : "Esta no es su foto: quitarla"}
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    <SectionTitle>Tus números</SectionTitle>
                    <div className="grid grid-cols-3 gap-2.5">
                      {stats.map(([label, value]) => (
                        <div
                          key={label}
                          className="rounded-3xl bg-[var(--surface)] px-3 py-4 text-center ring-1 ring-[var(--border)]/70"
                        >
                          <p className="display text-[22px] font-extrabold leading-none text-[var(--text)]">
                            {value}
                          </p>
                          <p className="mt-1.5 text-[13px] font-semibold leading-tight text-[var(--dim)]">
                            {label}
                          </p>
                        </div>
                      ))}
                    </div>

                    {topPlayed.length > 0 && (
                      <>
                        <SectionTitle>Tus más escuchadas</SectionTitle>
                        <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                          {topPlayed.map((t) => (
                            <TrackRow
                              key={t.id}
                              track={t}
                              list={list}
                              showPlayCount
                            />
                          ))}
                        </div>
                      </>
                    )}

                    {collaborations.length > 0 && (
                      <>
                        <SectionTitle>Colaboraciones en tu biblioteca</SectionTitle>
                        <div className="flex flex-wrap gap-2">
                          {collaborations.map((collab) => {
                            const target = artists.find(
                              (a) => normKey(a.name) === normKey(collab.name),
                            );
                            const label = `${collab.name} · ${collab.count} ${collab.count === 1 ? "canción" : "canciones"}`;
                            return target ? (
                              <button
                                key={collab.name}
                                type="button"
                                aria-label={`Abrir artista ${collab.name}`}
                                className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--border)] transition active:scale-[0.97]"
                                onClick={() => {
                                  setArtistDetail(target.name);
                                  window.scrollTo({ top: 0 });
                                }}
                              >
                                {label}
                              </button>
                            ) : (
                              <span
                                key={collab.name}
                                className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]/70"
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {detailArtist.primaryList.length > 0 && (
                      <>
                        <SectionTitle>
                          {detailArtist.featList.length > 0
                            ? "Sus canciones"
                            : "Canciones"}
                        </SectionTitle>
                        <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                          {detailArtist.primaryList.map((t) => (
                            <TrackRow key={t.id} track={t} list={list} />
                          ))}
                        </div>
                      </>
                    )}
                    {detailArtist.featList.length > 0 && (
                      <>
                        <SectionTitle>En colaboración</SectionTitle>
                        <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                          {detailArtist.featList.map((t) => (
                            <TrackRow key={t.id} track={t} list={list} />
                          ))}
                        </div>
                      </>
                    )}
                    {(() => {
                      // Álbumes suyos y álbumes donde aparece como
                      // invitado: los dos cuentan como «sus álbumes»
                      // en tu biblioteca.
                      const artistAlbums = albums.filter((album) =>
                        album.list.some((t) =>
                          creditedArtistNames(t.artist, t.title).some(
                            (credited) =>
                              normKey(credited) ===
                              normKey(detailArtist.name),
                          ),
                        ),
                      );
                      return artistAlbums.length > 0 ? (
                        <>
                          <SectionTitle>Álbumes</SectionTitle>
                          {albumGrid(artistAlbums)}
                        </>
                      ) : null;
                    })()}
                  </>
                );
              })()}

            {detailAlbum && (
              <>
                <div className="flex flex-col items-center pb-5 pt-2 text-center">
                  {(() => {
                    const cover =
                      detailAlbum.list.find((t) => t.artworkUrl) ?? detailAlbum.list[0];
                    return cover ? (
                      <Artwork track={cover} size={220} rounded="rounded-3xl" />
                    ) : null;
                  })()}
                  <h1 className="display mt-4 text-[28px] font-extrabold leading-tight">
                    {detailAlbum.name}
                  </h1>
                  <p className="mt-1 text-base font-semibold text-[var(--accent)]">
                    {detailAlbum.artist || "Artista desconocido"}
                  </p>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    {detailAlbum.list.length}{" "}
                    {detailAlbum.list.length === 1 ? "canción" : "canciones"}
                    {detailAlbum.list.some((t) => t.durationSec > 0) &&
                      ` · ${fmtTime(detailAlbum.list.reduce((a, t) => a + t.durationSec, 0))}`}
                    {detailAlbum.list.every((t) => t.trackNumber > 0)
                      ? " · en su orden original"
                      : ""}
                  </p>
                </div>
                <PlayAllButtons
                  list={detailAlbum.list}
                  contextLabel={`el álbum ${detailAlbum.name}`}
                  downloadLabel={`el álbum «${detailAlbum.name}»`}
                />
                <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                  {detailAlbum.list.map((t, i) => {
                    const disc = t.discNumber || 1;
                    const prevDisc =
                      i > 0 ? detailAlbum.list[i - 1]?.discNumber || 1 : disc;
                    const multiDisc = detailAlbum.list.some(
                      (x) => (x.discNumber || 1) > 1,
                    );
                    return (
                      <div key={t.id}>
                        {multiDisc && (i === 0 || disc !== prevDisc) && (
                          <p className="px-2 pb-1 pt-3 text-sm font-extrabold uppercase tracking-wide text-[var(--dim)]">
                            Disco {disc}
                          </p>
                        )}
                        <TrackRow
                          track={t}
                          list={detailAlbum.list}
                          showAlbum={false}
                          positionLabel={
                            t.trackNumber > 0 ? String(t.trackNumber) : "–"
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {detailPlaylist && (
              <>
                <div className="flex flex-col items-center pb-5 pt-2 text-center">
                  <PlaylistMosaic
                    tracks={detailPlaylist.trackIds
                      .map((id) => trackById.get(id))
                      .filter((t): t is Track => Boolean(t))}
                    size={200}
                    rounded="rounded-3xl"
                  />
                  <h1 className="display mt-4 text-[28px] font-extrabold leading-tight">
                    {detailPlaylist.name}
                  </h1>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    {detailPlaylist.trackIds.length}{" "}
                    {detailPlaylist.trackIds.length === 1 ? "canción" : "canciones"}
                  </p>
                </div>
                {(() => {
                  const list = detailPlaylist.trackIds
                    .map((id) => trackById.get(id))
                    .filter((t): t is Track => Boolean(t));
                  return (
                    <>
                      <PlayAllButtons
                        list={list}
                        contextLabel={`la lista ${detailPlaylist.name}`}
                        downloadLabel={`la lista «${detailPlaylist.name}»`}
                      />
                      {list.length === 0 ? (
                        <p className="rounded-3xl bg-[var(--surface)] p-6 text-center text-base text-[var(--dim)]">
                          Lista vacía. Añade canciones desde el menú «…» de cada
                          canción.
                        </p>
                      ) : (
                        <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                          {list.map((t) => (
                            <TrackRow
                              key={t.id}
                              track={t}
                              list={list}
                              onRemoveFromPlaylist={() =>
                                removeFromPlaylistMut.mutate({
                                  playlistId: detailPlaylist.id,
                                  trackId: t.id,
                                })
                              }
                            />
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
                <button
                  type="button"
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--surface)] px-5 py-3 text-base font-semibold text-red-500 ring-1 ring-[var(--border)]/70"
                  onClick={() => deletePlaylistMut.mutate(detailPlaylist.id)}
                >
                  <TrashIcon size={18} /> Eliminar lista
                </button>
              </>
            )}

            {detailSmart && smartDetail && (
              <>
                <div className="flex flex-col items-center pb-5 pt-2 text-center">
                  <PlaylistMosaic
                    tracks={detailSmart.list}
                    size={200}
                    rounded="rounded-3xl"
                  />
                  <h1 className="display mt-4 text-[28px] font-extrabold leading-tight">
                    {detailSmart.name}
                  </h1>
                  <p className="mt-1 max-w-sm text-base text-[var(--dim)]">
                    {detailSmart.description}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
                    {detailSmart.list.length}{" "}
                    {detailSmart.list.length === 1 ? "canción" : "canciones"}
                    {detailSmart.list.some((t) => t.durationSec > 0) &&
                      ` · ${fmtTime(detailSmart.list.reduce((a, t) => a + t.durationSec, 0))} de música`}
                  </p>
                </div>
                <PlayAllButtons
                  list={detailSmart.list}
                  contextLabel={`la lista ${detailSmart.name}`}
                  downloadLabel={`la lista «${detailSmart.name}»`}
                />
                {detailSmart.list.length === 0 ? (
                  <p className="rounded-3xl bg-[var(--surface)] p-6 text-center text-base text-[var(--dim)]">
                    {smartDetail === "mas-escuchadas"
                      ? "Aún no hay reproducciones registradas. En cuanto escuches música, aquí saldrán tus más escuchadas."
                      : smartDetail === "sin-escuchar"
                        ? "Ya has escuchado toda tu biblioteca. Nada pendiente por descubrir."
                        : "Aquí no hay canciones todavía."}
                  </p>
                ) : (
                  <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                    {detailSmart.list.map((t) => (
                      <TrackRow
                        key={t.id}
                        track={t}
                        list={detailSmart.list}
                        showPlayCount={smartDetail === "mas-escuchadas"}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {data && !inDetail && tab === "inicio" && (
          <div className="view-in pt-5">
            <div className="flex items-start justify-between gap-3 px-1">
              <div>
                <span className="sticker px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide">
                  <DiscIcon size={13} /> tu cinta · desde Telegram
                </span>
                <h1 className="display mt-2 text-[40px] font-extrabold leading-none">
                  Tu música<span className="text-[var(--accent)]">.</span>
                </h1>
                <p className="text-base text-[var(--dim)]">
                  {tracks.length === 0
                    ? "Desde tu Telegram, sin PC encendido."
                    : `${tracks.length} ${tracks.length === 1 ? "canción" : "canciones"} en tu biblioteca`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Subir música desde el iPhone"
                className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--accent)] transition active:scale-95"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={20} />
              </button>
            </div>

            {!connected ? (
              <ConnectCard
                onConnected={(username) => {
                  setNotice(
                    `Bot @${username} conectado. Reenvía tu música a tu canal privado y pulsa Sincronizar.`,
                  );
                  void invalidate();
                }}
                onError={setNotice}
              />
            ) : (
              <div className="mt-3 flex items-center gap-2 px-1">
                <span className="shrink-0 text-[var(--dim)]">
                  <SendIcon size={15} />
                </span>
                <p
                  className="min-w-0 flex-1 truncate text-[13px] text-[var(--dim)]"
                  title={
                    data.lastSyncAt
                      ? `Sincronizado con tu canal el ${new Date(data.lastSyncAt).toLocaleString("es-ES")}`
                      : "Aún sin sincronizar con tu canal"
                  }
                >
                  <span className="font-semibold text-[var(--text)]">
                    @{data.botUsername}
                  </span>
                  {" · "}
                  {sync.isPending
                    ? "sincronizando…"
                    : data.lastSyncAt
                      ? new Date(data.lastSyncAt).toLocaleString("es-ES", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "sin sincronizar"}
                </p>
                <button
                  type="button"
                  aria-label="Sincronizar con Telegram"
                  className="display flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-3 py-2 text-sm font-extrabold text-[var(--accent)] ring-1 ring-[var(--border)] transition active:scale-[0.97] disabled:opacity-50"
                  disabled={sync.isPending || !online}
                  onClick={() => sync.mutate(false)}
                >
                  <span className={sync.isPending ? "spin-slow" : ""}>
                    <RefreshIcon size={15} />
                  </span>
                  Sincronizar
                </button>
              </div>
            )}

            {uploading && (
              <p className="mt-4 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 text-center text-base font-semibold text-[var(--accent)]">
                Subiendo tu música…
              </p>
            )}

            {tracks.length === 0 && (
              <div className="mt-8 flex flex-col items-center rounded-3xl bg-[var(--surface)] px-6 py-10 text-center ring-1 ring-[var(--border)]/70">
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <MusicIcon size={38} />
                </span>
                <h2 className="display mt-4 text-[22px] font-extrabold">Tu biblioteca está vacía</h2>
                <p className="mt-2 max-w-sm text-base leading-relaxed text-[var(--dim)]">
                  {connected
                    ? "Reenvía tu música a tu canal privado (con el bot como administrador) o envíasela directamente al bot: entrará sola al abrir la app o al pulsar Sincronizar. El bot solo ve los mensajes nuevos desde que lo añadiste."
                    : "Conecta tu bot de Telegram y sincroniza tu canal privado, o sube archivos directamente desde tu iPhone."}{" "}
                  Al reproducir, cada canción queda en caché; tú eliges cuáles
                  descargar para escuchar sin conexión.
                </p>
                <button
                  type="button"
                  className={`${ghostBtn} mt-5`}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadIcon size={18} /> Subir desde el iPhone
                </button>
              </div>
            )}

            {tracks.length > 0 && continueTrack && (
              <div className="relative mt-5 overflow-hidden rounded-3xl bg-[var(--surface)] ring-1 ring-[var(--border)]/70">
                <BlurredArtworkBg
                  track={continueTrack}
                  className="absolute inset-0 h-full w-full scale-125 object-cover opacity-30 blur-2xl"
                />
                <div className="relative flex items-center gap-4 p-4">
                  <button
                    type="button"
                    aria-label={
                      current?.id === continueTrack.id
                        ? `Abrir reproductor: ${continueTrack.title}`
                        : `Seguir escuchando ${continueTrack.title}`
                    }
                    className="flex min-w-0 flex-1 items-center gap-4 text-left"
                    onClick={() => {
                      if (current?.id === continueTrack.id) setPlayerOpen(true);
                      else playFromList(recentPlayed, continueTrack);
                    }}
                  >
                    <Artwork track={continueTrack} size={76} rounded="rounded-2xl" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-extrabold uppercase tracking-wide text-[var(--accent)]">
                        Seguir escuchando
                      </span>
                      <span className="mt-0.5 block truncate text-lg font-bold leading-tight">
                        {continueTrack.title}
                      </span>
                      <span className="block truncate text-base text-[var(--dim)]">
                        {continueTrack.artist || "Artista desconocido"}
                        {continueTrack.album ? ` · ${continueTrack.album}` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={
                      current?.id === continueTrack.id && isPlaying
                        ? "Pausar"
                        : `Reproducir ${continueTrack.title}`
                    }
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_4px_0_rgba(0,0,0,0.4)] transition active:translate-y-0.5 active:shadow-none"
                    onClick={() => {
                      if (current?.id === continueTrack.id) togglePlay();
                      else playFromList(recentPlayed, continueTrack);
                    }}
                  >
                    {loadingId === continueTrack.id ? (
                      <span className="spin-slow">
                        <DiscIcon size={24} />
                      </span>
                    ) : current?.id === continueTrack.id && isPlaying ? (
                      <PauseIcon size={24} />
                    ) : (
                      <PlayIcon size={24} />
                    )}
                  </button>
                </div>
                {current?.id === continueTrack.id && duration > 0 && (
                  <div className="relative h-[3px] bg-white/10">
                    <div
                      className="h-full bg-[var(--accent)] transition-[width] duration-300"
                      style={{
                        width: `${Math.min(100, (currentTime / duration) * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {dailyMix.length > 0 && (
              <div className="relative mt-5 overflow-hidden rounded-3xl bg-[var(--surface)] ring-1 ring-[var(--border)]/70">
                <div className="absolute inset-0 opacity-25">
                  <PlaylistMosaic
                    tracks={dailyMix}
                    size={160}
                    rounded="rounded-none"
                    fluid
                  />
                </div>
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-transparent" />
                <div className="relative flex items-center gap-4 p-4">
                  <button
                    type="button"
                    aria-label="Ver el Mix del día"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setSmartDetail("mix")}
                  >
                    <span className="flex items-center gap-1.5 text-[13px] font-extrabold uppercase tracking-wide text-[var(--accent)]">
                      <SparklesIcon size={14} /> Mix del día
                    </span>
                    <span className="mt-0.5 block text-lg font-bold leading-tight">
                      {dailyMix.length} canciones para hoy
                    </span>
                    <span className="block text-sm text-white/70">
                      Lo que más suena, tus favoritas y alguna por
                      descubrir. Toca para verlo.
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Reproducir el Mix del día"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_4px_0_rgba(0,0,0,0.4)] transition active:translate-y-0.5 active:shadow-none"
                    onClick={() => {
                      const first = dailyMix[0];
                      if (first) playFromList(dailyMix, first, false);
                    }}
                  >
                    <PlayIcon size={24} />
                  </button>
                </div>
              </div>
            )}

            {albums.length > 0 && (
              <>
                <SectionTitle
                  action={
                    <button
                      type="button"
                      className="text-base font-bold text-[var(--accent)]"
                      onClick={() => setTab("artistas")}
                    >
                      Ver todos
                    </button>
                  }
                >
                  Álbumes
                </SectionTitle>
                {albumCarousel(albums.slice(0, 10))}
              </>
            )}

            {recentlyAdded.length > 0 && (
              <>
                <SectionTitle>Añadidas hace poco</SectionTitle>
                {trackCarousel(recentlyAdded)}
              </>
            )}

            {tracks.length > 0 && (
              <div className="mt-8">
                <PlayAllButtons
                  list={tracks}
                  contextLabel="toda tu biblioteca"
                  downloadLabel="toda tu biblioteca"
                />
              </div>
            )}

            {mostPlayed.length > 0 && (
              <>
                <SectionTitle>Más escuchadas</SectionTitle>
                <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                  {mostPlayed.map((t) => (
                    <TrackRow key={t.id} track={t} list={mostPlayed} showPlayCount />
                  ))}
                </div>
              </>
            )}

            {favorites.length > 0 && (
              <>
                <SectionTitle
                  action={
                    <button
                      type="button"
                      className="text-base font-bold text-[var(--accent)]"
                      onClick={() => {
                        setFilter("favoritas");
                        setTab("biblioteca");
                      }}
                    >
                      Ver todas
                    </button>
                  }
                >
                  Favoritas
                </SectionTitle>
                <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                  {favorites.slice(0, 5).map((t) => (
                    <TrackRow key={t.id} track={t} list={favorites} />
                  ))}
                </div>
              </>
            )}

            {tracks.length > 0 && (
              <>
                <SectionTitle>Tu biblioteca en números</SectionTitle>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      ["Canciones", String(tracks.length)],
                      ["Artistas", String(artists.length)],
                      ["Álbumes", String(albums.length)],
                      [
                        "De música",
                        libraryStats.totalSec >= 3600
                          ? `${Math.floor(libraryStats.totalSec / 3600)} h ${Math.round((libraryStats.totalSec % 3600) / 60)} min`
                          : `${Math.round(libraryStats.totalSec / 60)} min`,
                      ],
                      ["Reproducciones", String(libraryStats.totalPlays)],
                      [
                        "Explorada",
                        `${libraryStats.exploredPct} %`,
                      ],
                    ] as Array<[string, string]>
                  ).map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-3xl bg-[var(--surface)] px-3 py-4 text-center ring-1 ring-[var(--border)]/70"
                    >
                      <p className="display text-[22px] font-extrabold leading-none text-[var(--text)]">
                        {value}
                      </p>
                      <p className="mt-1.5 text-[13px] font-semibold leading-tight text-[var(--dim)]">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 px-1 text-sm text-[var(--dim)]">
                  Has escuchado {libraryStats.playedTracks} de{" "}
                  {tracks.length} canciones
                  {featOnlyArtists > 0
                    ? ` · ${featOnlyArtists} artistas solo aparecen en colaboraciones`
                    : ""}
                  .
                </p>
                {libraryStats.topArtist && (
                  <button
                    type="button"
                    aria-label={`Abrir artista ${libraryStats.topArtist.name}, tu artista más escuchado`}
                    className="mt-3 flex w-full items-center gap-3 rounded-3xl bg-[var(--surface)] p-4 text-left ring-1 ring-[var(--border)]/70 transition active:scale-[0.99]"
                    onClick={() =>
                      openArtist(libraryStats.topArtist?.name ?? "")
                    }
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                      <ChartIcon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[var(--dim)]">
                        Tu artista más escuchado
                      </span>
                      <span className="block truncate text-base font-bold">
                        {libraryStats.topArtist.name} ·{" "}
                        {libraryStats.topArtist.plays}{" "}
                        {libraryStats.topArtist.plays === 1
                          ? "reproducción"
                          : "reproducciones"}
                      </span>
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {data && !inDetail && tab === "biblioteca" && (
          <div className="view-in pt-5">
            <div className="flex items-center justify-between gap-3 px-1">
              <h1 className="display text-[36px] font-extrabold leading-none">Biblioteca<span className="text-[var(--accent)]">.</span></h1>
              <button
                type="button"
                aria-label="Subir música desde el iPhone"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--accent)] transition active:scale-95"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={20} />
              </button>
            </div>
            <label className="relative mt-4 block">
              <span className="sr-only">Buscar en tu biblioteca</span>
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                <SearchIcon size={19} />
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Canción, artista o álbum"
                className="w-full rounded-full bg-[var(--surface-2)] py-2.5 pl-11 pr-4 text-base text-[var(--text)] outline-none placeholder:text-[var(--dim)] focus:ring-2 focus:ring-[var(--accent)]/70"
              />
            </label>
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar biblioteca">
              {(
                [
                  ["todas", "Todas"],
                  ["favoritas", "Favoritas"],
                  ["descargadas", "Descargadas"],
                  ["recientes", "Recientes"],
                ] as [LibraryFilter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  className={`rounded-full px-4 py-2 text-sm font-bold transition active:scale-[0.97] ${
                    filter === value
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "bg-[var(--surface-2)] text-[var(--dim)] ring-1 ring-[var(--border)]"
                  }`}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {libraryList.length > 0 && <div className="mt-4"><PlayAllButtons list={libraryList} /></div>}

            {libraryList.length === 0 ? (
              <div className="mt-8 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center ring-1 ring-[var(--border)]/70">
                <p className="text-lg font-bold">
                  {search
                    ? `Sin resultados para «${search}»`
                    : filter === "favoritas"
                      ? "Aún no tienes favoritas"
                      : filter === "descargadas"
                        ? "Nada descargado todavía"
                        : "Tu biblioteca está vacía"}
                </p>
                <p className="mx-auto mt-2 max-w-sm text-base text-[var(--dim)]">
                  {filter === "descargadas"
                    ? "Descarga canciones desde su menú «…» o desde el reproductor para escucharlas sin conexión."
                    : filter === "favoritas"
                      ? "Toca el corazón en el reproductor o en el menú de una canción."
                      : "Sincroniza tu canal de Telegram o sube archivos desde tu iPhone."}
                </p>
              </div>
            ) : (
              <>
                <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                  {libraryList.map((t) => (
                    <TrackRow key={t.id} track={t} list={libraryList} />
                  ))}
                </div>
                <p className="mt-4 text-center text-sm text-[var(--dim)]">
                  {libraryList.length}{" "}
                  {libraryList.length === 1 ? "canción" : "canciones"}
                  {libraryList.some((t) => t.durationSec > 0) &&
                    ` · ${fmtTime(libraryList.reduce((a, t) => a + t.durationSec, 0))} de música`}
                </p>
              </>
            )}
          </div>
        )}

        {data && !inDetail && tab === "artistas" && (
          <div className="view-in pt-5">
            <h1 className="display px-1 text-[36px] font-extrabold leading-none">Artistas<span className="text-[var(--accent)]">.</span></h1>
            {artists.length > 0 && (
              <p className="mt-2 px-1 text-sm font-semibold text-[var(--dim)]">
                {artists.length} artistas
                {featOnlyArtists > 0
                  ? ` · ${featOnlyArtists} solo en colaboraciones`
                  : ""}
                {" · "}
                {artistsWithPhoto} con su foto original
                {artistsWithBio > 0 ? ` · ${artistsWithBio} con ficha` : ""}
              </p>
            )}
            {artists.length > 0 && (
              <>
                <label className="relative mt-4 block">
                  <span className="sr-only">Buscar artista</span>
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                    <SearchIcon size={19} />
                  </span>
                  <input
                    value={artistSearch}
                    onChange={(e) => setArtistSearch(e.target.value)}
                    placeholder="Buscar artista o género"
                    className="w-full rounded-full bg-[var(--surface-2)] py-2.5 pl-11 pr-4 text-base text-[var(--text)] outline-none placeholder:text-[var(--dim)] focus:ring-2 focus:ring-[var(--accent)]/70"
                  />
                </label>
                <div
                  className="mt-3 flex flex-wrap gap-2"
                  role="group"
                  aria-label="Filtrar artistas"
                >
                  {(
                    [
                      ["todos", `Todos · ${artists.length}`],
                      [
                        "principales",
                        `Principales · ${artists.length - featOnlyArtists}`,
                      ],
                      [
                        "colaboraciones",
                        `Solo en colaboración · ${featOnlyArtists}`,
                      ],
                    ] as [ArtistFilter, string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={artistFilter === value}
                      className={`rounded-full px-4 py-2 text-sm font-bold transition active:scale-[0.97] ${
                        artistFilter === value
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface-2)] text-[var(--dim)] ring-1 ring-[var(--border)]"
                      }`}
                      onClick={() => setArtistFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            {artistProgress && (
              <div
                role="status"
                className="mt-4 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]/70"
              >
                <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                  <span className="spin-slow text-[var(--accent)]">
                    <RefreshIcon size={16} />
                  </span>
                  Buscando fotos y fichas de tus artistas
                  {artistProgress.total > 0
                    ? ` · ${artistProgress.done} de ${artistProgress.total}`
                    : "…"}
                </p>
                <div
                  className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]"
                  role="progressbar"
                  aria-label="Progreso de búsqueda de fotos de artista"
                  aria-valuemin={0}
                  aria-valuemax={artistProgress.total || 1}
                  aria-valuenow={artistProgress.done}
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                    style={{
                      width: `${
                        artistProgress.total > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (artistProgress.done / artistProgress.total) *
                                  100,
                              ),
                            )
                          : 8
                      }%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-sm text-[var(--dim)]">
                  Empezando por los que más escuchas. Puedes seguir usando
                  la app mientras tanto.
                </p>
              </div>
            )}
            {artists.length === 0 ? (
              <p className="mt-8 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center text-base text-[var(--dim)] ring-1 ring-[var(--border)]/70">
                Cuando añadas música, aquí aparecerán tus artistas con su foto y
                sus álbumes.
              </p>
            ) : visibleArtists.length === 0 ? (
              <p className="mt-8 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center text-base text-[var(--dim)] ring-1 ring-[var(--border)]/70">
                Ningún artista coincide con «{artistSearch}».
              </p>
            ) : (
              <div className="mt-4 rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                {visibleArtists.map((artist) => {
                  const cover =
                    artist.list.find((t) => t.artworkUrl) ?? artist.list[0];
                  const profile = profileFor(artist.name);
                  const facts = profile?.genre ?? "";
                  return (
                    <button
                      key={artist.name}
                      type="button"
                      aria-label={`Abrir artista ${artist.name}`}
                      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition active:scale-[0.99] active:bg-[var(--surface-2)]"
                      onClick={() => setArtistDetail(artist.name)}
                    >
                      {cover && (
                        <ArtistAvatar
                          name={artist.name}
                          cover={cover}
                          photoUrl={profile?.photoUrl ?? null}
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-semibold">
                          {artist.name}
                        </span>
                        <span className="block truncate text-sm text-[var(--dim)]">
                          {artist.primaryList.length === 0
                            ? `En ${artist.featList.length} ${artist.featList.length === 1 ? "colaboración" : "colaboraciones"}`
                            : `${artist.list.length} ${artist.list.length === 1 ? "canción" : "canciones"}${artist.featList.length > 0 ? ` · ${artist.featList.length} en colaboración` : ""}`}
                          {facts ? ` · ${facts}` : ""}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {albums.length > 0 &&
              artistFilter === "todos" &&
              !artistSearch.trim() && (
              <>
                <SectionTitle>Álbumes</SectionTitle>
                {albumGrid(albums)}
              </>
            )}
          </div>
        )}

        {data && !inDetail && tab === "listas" && (
          <div className="view-in pt-5">
            <div className="flex items-center justify-between gap-3 px-1">
              <h1 className="display text-[36px] font-extrabold leading-none">Listas<span className="text-[var(--accent)]">.</span></h1>
              <button
                type="button"
                aria-label="Crear lista"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--accent)] transition active:scale-95"
                onClick={() => setCreatePlaylistOpen(true)}
              >
                <PlusIcon size={22} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                aria-label={`Ver favoritas: ${favorites.length} canciones`}
                className="relative min-h-[136px] overflow-hidden rounded-3xl text-left text-white shadow-lg shadow-black/50 ring-1 ring-white/15 transition active:scale-[0.98]"
                onClick={() => {
                  setFilter("favoritas");
                  setTab("biblioteca");
                }}
              >
                <span className="absolute inset-0">
                  <PlaylistMosaic tracks={favorites} size={160} rounded="rounded-none" fluid />
                </span>
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-[var(--accent)]/30" />
                <span className="relative flex h-full min-h-[136px] flex-col justify-end p-4">
                  <HeartFilledIcon size={24} />
                  <span className="mt-1.5 block text-lg font-extrabold leading-tight">Favoritas</span>
                  <span className="text-sm text-white/85">
                    {favorites.length} {favorites.length === 1 ? "canción" : "canciones"}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Ver descargadas: ${downloadedIds.size} canciones`}
                className="relative min-h-[136px] overflow-hidden rounded-3xl text-left text-white shadow-lg shadow-black/50 ring-1 ring-white/15 transition active:scale-[0.98]"
                onClick={() => {
                  setFilter("descargadas");
                  setTab("biblioteca");
                }}
              >
                <span className="absolute inset-0">
                  <PlaylistMosaic
                    tracks={tracks.filter((t) => downloadedIds.has(t.id))}
                    size={160}
                    rounded="rounded-none"
                    fluid
                  />
                </span>
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-white/15" />
                <span className="relative flex h-full min-h-[136px] flex-col justify-end p-4">
                  <DownloadIcon size={24} />
                  <span className="mt-1.5 block text-lg font-extrabold leading-tight">Descargadas</span>
                  <span className="text-sm text-white/85">
                    {downloadedIds.size}{" "}
                    {downloadedIds.size === 1 ? "canción" : "canciones"}
                    {offlineBytes.download > 0
                      ? ` · ${fmtBytes(offlineBytes.download)}`
                      : ""}
                  </span>
                </span>
              </button>
            </div>

            <SectionTitle>Listas inteligentes</SectionTitle>
            <p className="-mt-1 mb-3 px-1 text-sm text-[var(--dim)]">
              Se hacen solas desde tu biblioteca y se actualizan con ella.
            </p>
            <div className="rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
              {(
                [
                  [
                    "mix",
                    "Mix del día",
                    `${dailyMix.length} canciones para hoy`,
                    dailyMix,
                    <SparklesIcon key="i" size={14} />,
                  ],
                  [
                    "mas-escuchadas",
                    "Más escuchadas",
                    `${smartLists["mas-escuchadas"].length} canciones con más reproducciones`,
                    smartLists["mas-escuchadas"],
                    <FlameIcon key="i" size={14} />,
                  ],
                  [
                    "sin-escuchar",
                    "Sin escuchar",
                    `${smartLists["sin-escuchar"].length} por descubrir`,
                    smartLists["sin-escuchar"],
                    <MusicIcon key="i" size={14} />,
                  ],
                  [
                    "anadidas",
                    "Añadidas hace poco",
                    "Las últimas en entrar",
                    smartLists.anadidas,
                    <ClockIcon key="i" size={14} />,
                  ],
                  [
                    "colaboraciones",
                    "Colaboraciones",
                    `${smartLists.colaboraciones.length} con featuring y dúos`,
                    smartLists.colaboraciones,
                    <ArtistIcon key="i" size={14} />,
                  ],
                ] as Array<[SmartListKey, string, string, Track[], ReactNode]>
              ).map(([key, name, subtitle, list, icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={`Abrir lista inteligente ${name}: ${subtitle}`}
                  className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition active:scale-[0.99] active:bg-[var(--surface-2)]"
                  onClick={() => setSmartDetail(key)}
                >
                  <span className="relative shrink-0">
                    <PlaylistMosaic tracks={list} size={54} />
                    <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] ring-2 ring-[var(--surface)]">
                      {icon}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">
                      {name}
                    </span>
                    <span className="block truncate text-sm text-[var(--dim)]">
                      {subtitle}
                    </span>
                  </span>
                </button>
              ))}
            </div>

            <SectionTitle>Tus listas</SectionTitle>
            {playlists.length === 0 ? (
              <div className="mt-2 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center ring-1 ring-[var(--border)]/70">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <ListIcon size={30} />
                </span>
                <h2 className="display mt-4 text-xl font-extrabold">Crea tu primera lista</h2>
                <p className="mx-auto mt-1 max-w-xs text-base text-[var(--dim)]">
                  Para entrenar, conducir, lo que sea. Añade canciones desde el
                  menú «…» de cada una.
                </p>
                <button
                  type="button"
                  className={`${primaryBtn} mx-auto mt-5`}
                  onClick={() => setCreatePlaylistOpen(true)}
                >
                  <PlusIcon size={18} /> Nueva lista
                </button>
              </div>
            ) : (
              <div className="mt-2 rounded-3xl bg-[var(--surface)] p-2 ring-1 ring-[var(--border)]/70">
                {playlists.map((pl) => {
                  const plTracks = pl.trackIds
                    .map((id) => trackById.get(id))
                    .filter((t): t is Track => Boolean(t));
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      aria-label={`Abrir lista ${pl.name}`}
                      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition active:scale-[0.99] active:bg-[var(--surface-2)]"
                      onClick={() => setPlaylistDetail(pl.id)}
                    >
                      <PlaylistMosaic tracks={plTracks} size={54} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-semibold">
                          {pl.name}
                        </span>
                        <span className="block text-sm text-[var(--dim)]">
                          {pl.trackIds.length}{" "}
                          {pl.trackIds.length === 1 ? "canción" : "canciones"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {data && !inDetail && tab === "ajustes" && (
          <div className="view-in pt-5">
            <h1 className="display px-1 text-[36px] font-extrabold leading-none">Ajustes<span className="text-[var(--accent)]">.</span></h1>

            <SectionTitle>Apariencia</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <DiscIcon size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold">Color de los detalles</p>
                  <p className="text-sm text-[var(--dim)]">
                    Botones, progreso, enlaces y estados activos sobre fondo
                    negro.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                {ACCENT_PRESETS.map((preset) => {
                  const selected = accent === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-label={`Color ${preset.name}`}
                      aria-pressed={selected}
                      onClick={() => chooseAccent(preset.value)}
                      className={`flex h-11 w-11 items-center justify-center rounded-full transition active:scale-90 ${
                        selected
                          ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--surface)]"
                          : "ring-1 ring-white/15"
                      }`}
                      style={{
                        backgroundColor: preset.value,
                        color: onAccentFor(preset.value),
                      }}
                    >
                      {selected && <CheckIcon size={20} />}
                    </button>
                  );
                })}
                <span className="relative inline-flex h-11 w-11 shrink-0">
                  <input
                    type="color"
                    aria-label="Color personalizado"
                    value={accent}
                    onChange={(e) => chooseAccent(e.target.value)}
                    className={`color-swatch h-11 w-11 cursor-pointer rounded-full transition active:scale-90 ${
                      ACCENT_PRESETS.some((preset) => preset.value === accent)
                        ? "ring-1 ring-white/15"
                        : "ring-2 ring-white ring-offset-2 ring-offset-[var(--surface)]"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    style={{ color: onAccentFor(accent) }}
                  >
                    {ACCENT_PRESETS.some(
                      (preset) => preset.value === accent,
                    ) ? (
                      <PlusIcon size={20} />
                    ) : (
                      <CheckIcon size={20} />
                    )}
                  </span>
                </span>
              </div>
              <p className="mt-4 flex items-center justify-between gap-3 text-sm">
                <span className="text-[var(--dim)]">
                  Seleccionado:{" "}
                  <strong className="font-bold text-[var(--accent)]">
                    {ACCENT_PRESETS.find((preset) => preset.value === accent)
                      ?.name ?? "Personalizado"}
                  </strong>
                </span>
                <span className="shrink-0 text-[var(--dim)]">
                  Se guarda en este iPhone
                </span>
              </p>
            </div>

            <SectionTitle>Telegram</SectionTitle>
            {connected ? (
              <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                    <SendIcon size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold">
                      @{data.botUsername}
                    </p>
                    <p className="text-sm text-[var(--dim)]">
                      {data.botName} · conectado
                    </p>
                  </div>
                  <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-400">
                    <CheckIcon size={14} /> Activo
                  </span>
                </div>
                <button
                  type="button"
                  className={`${primaryBtn} mt-4 w-full`}
                  disabled={sync.isPending || !online}
                  onClick={() => sync.mutate(false)}
                >
                  <span className={sync.isPending ? "spin-slow" : ""}>
                    <RefreshIcon size={18} />
                  </span>
                  {sync.isPending ? "Buscando canciones nuevas…" : "Sincronizar ahora"}
                </button>
                <button
                  type="button"
                  className="mt-3 w-full rounded-full bg-[var(--surface-2)] px-5 py-3 text-base font-semibold text-red-500"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate()}
                >
                  Desconectar bot
                </button>
                <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
                  El token se guarda solo en el servidor de esta app, nunca en tu
                  iPhone ni en enlaces. Si lo revocas en BotFather, desconecta y
                  vuelve a conectar con el nuevo.
                </p>
              </div>
            ) : (
              <ConnectCard
                onConnected={(username) => {
                  setNotice(`Bot @${username} conectado.`);
                  void invalidate();
                }}
                onError={setNotice}
              />
            )}

            <SectionTitle>Portadas</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <p className="flex items-center justify-between gap-3 text-base">
                <span className="flex items-center gap-2 font-semibold">
                  <DiscIcon size={18} /> Sin portada o por revisar
                </span>
                <span className="shrink-0 whitespace-nowrap text-[var(--dim)]">
                  {needsArtworkIds.length}{" "}
                  {needsArtworkIds.length === 1 ? "canción" : "canciones"}
                </span>
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
                {needsArtworkIds.length === 0
                  ? "Cada canción usa la portada incrustada en su archivo; solo se busca fuera cuando el archivo no trae ninguna."
                  : "Se usa primero la portada incrustada en el archivo de cada canción, la que ves en Telegram. Solo si el archivo no trae ninguna se busca en iTunes. También se hace solo al abrir la app."}
              </p>
              <button
                type="button"
                className={`${ghostBtn} mt-4 w-full`}
                disabled={fillArtworkPending || syncPending || !online}
                onClick={() => fillArtworkMutate(true)}
              >
                <span
                  className={fillArtworkPending || syncPending ? "spin-slow" : ""}
                >
                  <RefreshIcon size={18} />
                </span>
                {fillArtworkPending
                  ? "Revisando portadas…"
                  : syncPending
                    ? "Sincronizando con Telegram…"
                    : "Revisar portadas ahora"}
              </button>
            </div>

            <SectionTitle>Álbumes</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <div className="space-y-3 text-base">
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <DiscIcon size={18} /> Álbumes
                  </span>
                  <span className="text-[var(--dim)]">
                    {albums.length} {albums.length === 1 ? "álbum" : "álbumes"}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <MusicIcon size={18} /> Sin álbum
                  </span>
                  <span className="text-[var(--dim)]">
                    {tracksWithoutAlbum}{" "}
                    {tracksWithoutAlbum === 1 ? "canción" : "canciones"}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <ListIcon size={18} /> Sin número de pista
                  </span>
                  <span className="text-[var(--dim)]">
                    {tracksWithoutTrackNumber}{" "}
                    {tracksWithoutTrackNumber === 1 ? "canción" : "canciones"}
                  </span>
                </p>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
                {tracksWithoutAlbum === 0 && tracksWithoutTrackNumber === 0
                  ? "Cada canción tiene su álbum y su número de pista: los álbumes suenan en su orden original."
                  : "El álbum y el número de pista se completan solos al abrir la app, buscando en iTunes y en las etiquetas del propio archivo. Este botón reintenta todo."}
              </p>
              <button
                type="button"
                className={`${ghostBtn} mt-4 w-full`}
                disabled={
                  !online ||
                  completeAlbumsPending ||
                  (tracksWithoutAlbum === 0 && tracksWithoutTrackNumber === 0)
                }
                onClick={() => completeAlbumsRun(true)}
              >
                <span className={completeAlbumsPending ? "spin-slow" : ""}>
                  <RefreshIcon size={18} />
                </span>
                {completeAlbumsPending
                  ? "Completando álbumes…"
                  : "Completar álbumes y orden"}
              </button>
            </div>

            <SectionTitle>Artistas</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <div className="space-y-3 text-base">
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <ArtistIcon size={18} /> Con foto oficial
                  </span>
                  <span className="text-[var(--dim)]">
                    {artistsWithPhoto} de {artists.length}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <ImageIcon size={18} /> Sin foto todavía
                  </span>
                  <span className="text-[var(--dim)]">
                    {Math.max(0, artists.length - artistsWithPhoto)}{" "}
                    {artists.length - artistsWithPhoto === 1
                      ? "artista"
                      : "artistas"}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <LyricsIcon size={18} /> Con ficha
                  </span>
                  <span className="text-[var(--dim)]">
                    {artistsWithBio} de {artists.length}
                  </span>
                </p>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
                La foto oficial y la ficha de cada artista se buscan
                solas al abrir la app en Apple Music —también las de
                quienes solo aparecen en featuring, identificando a
                cada artista cruzando tus canciones con su catálogo,
                para no confundirlo con un homónimo—, empezando por
                los que más escuchas, y se guardan en este iPhone para
                verlas sin conexión. Quien no tenga foto en Apple
                Music se queda con la portada de sus canciones, salvo que subas
                su foto desde su ficha: la tuya manda siempre y esta
                revisión no la toca, ni tampoco las fotos que hayas
                quitado.
              </p>
              {artistProgress && (
                <div
                  className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]"
                  role="progressbar"
                  aria-label="Progreso de búsqueda de fotos de artista"
                  aria-valuemin={0}
                  aria-valuemax={artistProgress.total || 1}
                  aria-valuenow={artistProgress.done}
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                    style={{
                      width: `${
                        artistProgress.total > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (artistProgress.done / artistProgress.total) *
                                  100,
                              ),
                            )
                          : 8
                      }%`,
                    }}
                  />
                </div>
              )}
              <button
                type="button"
                className={`${ghostBtn} mt-4 w-full`}
                disabled={
                  !online ||
                  artists.length === 0 ||
                  enrichArtistsPending ||
                  Boolean(artistProgress)
                }
                onClick={() => startArtistRun(true, true)}
              >
                <span
                  className={
                    enrichArtistsPending || artistProgress ? "spin-slow" : ""
                  }
                >
                  <RefreshIcon size={18} />
                </span>
                {artistProgress
                  ? `Buscando fotos y fichas… ${artistProgress.done} de ${artistProgress.total}`
                  : "Buscar fotos y fichas ahora"}
              </button>
            </div>

            <SectionTitle>Sin conexión</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <div className="space-y-3 text-base">
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <DownloadIcon size={18} /> Descargadas
                  </span>
                  <span className="text-[var(--dim)]">
                    {downloadedIds.size}{" "}
                    {downloadedIds.size === 1 ? "canción" : "canciones"}
                    {offlineBytes.download > 0
                      ? ` · ${fmtBytes(offlineBytes.download)}`
                      : ""}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <ClockIcon size={18} /> Caché temporal
                  </span>
                  <span className="text-[var(--dim)]">
                    {cachedIds.size} {cachedIds.size === 1 ? "canción" : "canciones"} ·{" "}
                    {fmtBytes(offlineBytes.cache)}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <ImageIcon size={18} /> Portadas y fotos guardadas
                  </span>
                  <span className="text-[var(--dim)]">
                    {artworkUrls.size} portadas · {photoUrls.size} fotos ·{" "}
                    {fmtBytes(offlineBytes.artwork)}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <LyricsIcon size={18} /> Letras sin conexión
                  </span>
                  <span className="text-[var(--dim)]">
                    {
                      tracks.filter(
                        (t) => downloadedIds.has(t.id) && lyricsFoundIds.has(t.id),
                      ).length
                    }{" "}
                    de {downloadedIds.size} descargadas
                  </span>
                </p>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
                Tu biblioteca, las portadas y las letras de lo descargado se
                guardan en este iPhone: si abres la app sin conexión, verás tu
                música y sonará lo descargado (y lo que tengas en caché, las 25
                últimas escuchadas). Puedes descargar un álbum, una lista o un
                artista entero desde su pantalla. iOS puede limpiar la caché
                temporal si falta espacio: lo importante, descárgalo.
              </p>
              <button
                type="button"
                className={`${primaryBtn} mt-4 w-full`}
                disabled={!online || tracks.length === 0 || Boolean(bulkDownload)}
                onClick={() => void downloadMany(tracks, "toda tu biblioteca")}
              >
                <DownloadIcon size={18} /> Descargar toda la biblioteca
              </button>
              {tracks.some(
                (t) => downloadedIds.has(t.id) && !lyricsIds.has(t.id),
              ) && (
                <button
                  type="button"
                  className={`${ghostBtn} mt-3 w-full`}
                  disabled={!online || lyricsDownloading}
                  onClick={() => {
                    const missing = tracks.filter(
                      (t) => downloadedIds.has(t.id) && !lyricsIds.has(t.id),
                    );
                    setLyricsDownloading(true);
                    void (async () => {
                      let saved = 0;
                      let idx = 0;
                      const workers = Array.from(
                        { length: Math.min(3, missing.length) },
                        async () => {
                          while (idx < missing.length) {
                            const track = missing[idx++];
                            if (!track) break;
                            const status = await ensureOfflineExtras(track, {
                              lyrics: true,
                            });
                            if (status === "saved" || status === "already") {
                              saved++;
                            }
                          }
                        },
                      );
                      await Promise.all(workers);
                      await refreshOffline();
                      setLyricsDownloading(false);
                      setNotice(
                        saved > 0
                          ? `Letras guardadas para ${saved} ${saved === 1 ? "canción descargada" : "canciones descargadas"}: ya funcionan sin conexión.`
                          : "No se encontraron letras nuevas para tus descargas.",
                      );
                    })();
                  }}
                >
                  <span className={lyricsDownloading ? "spin-slow" : ""}>
                    <LyricsIcon size={18} />
                  </span>
                  {lyricsDownloading
                    ? "Guardando letras…"
                    : `Guardar las letras que faltan (${tracks.filter((t) => downloadedIds.has(t.id) && !lyricsIds.has(t.id)).length})`}
                </button>
              )}
              <button
                type="button"
                className={`${ghostBtn} mt-3 w-full`}
                disabled={cachedIds.size === 0}
                onClick={() => {
                  void offlineClearCache().then(refreshOffline);
                  setNotice("Caché temporal borrada. Tus descargas se conservan.");
                }}
              >
                <TrashIcon size={18} /> Borrar caché temporal
              </button>
            </div>

            <SectionTitle>Velocidad</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 text-base leading-relaxed ring-1 ring-[var(--border)]/70">
              <p>
                Un MP3 a 320 kbps consume unos <strong>40 KB por segundo</strong>:
                una canción de 4 minutos pesa unos 9,6 MB. Con solo 5 Mbps ya vas
                a más de 15 veces la velocidad de reproducción, así que con wifi
                en casa o 4G/5G fuera el arranque es de medio segundo a un par de
                segundos la primera vez.
              </p>
              <p className="mt-3 text-[var(--dim)]">
                Después, la caché hace que suene al instante. Tu PC no guarda
                nada ni tiene que estar encendido: la música vive en tu Telegram
                y esta app hace de puente.
              </p>
            </div>

            <SectionTitle>Cómo añadir música</SectionTitle>
            <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]/70">
              <ol className="list-decimal space-y-2 pl-5 text-base leading-relaxed">
                <li>
                  Reenvía canciones a tu <strong>canal privado</strong> de Telegram
                  (con tu bot como administrador) o envíaselas directamente al bot
                  en su chat.
                </li>
                <li>
                  Vuelve aquí y pulsa <strong>Sincronizar</strong>. Aparecerán con
                  portada, álbum y letra sincronizada cuando existan.
                </li>
                <li>
                  Archivos de <strong>20 MB o menos</strong>: MP3 y AAC perfectos;
                  FLAC grandes quedan fuera por el límite de los bots.
                </li>
                <li>
                  También puedes <strong>subir archivos desde tu iPhone</strong>{" "}
                  con el botón de subida.
                </li>
              </ol>
              <button
                type="button"
                className={`${ghostBtn} mt-4 w-full`}
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={18} /> Subir desde el iPhone
              </button>
            </div>

            <SectionTitle>MusicP3 · tu app fuera de Muse</SectionTitle>
            <MusicP3Card />
          </div>
        )}
      </main>

      {notice && (
        <div
          role="status"
          className={`fixed inset-x-4 z-[70] mx-auto max-w-lg rounded-2xl bg-[var(--accent)] px-4 py-3 text-center text-sm font-bold text-[var(--on-accent)] shadow-2xl ring-1 ring-black/20 ${
            bulkDownload
              ? current
                ? "bottom-80"
                : "bottom-64"
              : current
                ? "bottom-52"
                : "bottom-36"
          }`}
        >
          {notice}
        </div>
      )}

      {bulkDownload && (
        <div
          role="status"
          aria-label={`Descargando ${bulkDownload.label}: ${bulkDownload.done + bulkDownload.failed} de ${bulkDownload.total}`}
          className={`fixed inset-x-4 z-[65] mx-auto max-w-lg rounded-3xl bg-[var(--surface)] px-4 py-3 shadow-2xl shadow-black/60 ring-1 ring-white/10 ${
            current ? "bottom-52" : "bottom-36"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
              <DownloadIcon size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">
                Descargando {bulkDownload.label}
              </p>
              <p className="truncate text-xs text-[var(--dim)]">
                {bulkDownload.done + bulkDownload.failed} de{" "}
                {bulkDownload.total}
                {bulkDownload.currentTitle
                  ? ` · ${bulkDownload.currentTitle}`
                  : ""}
                {bulkDownload.failed > 0
                  ? ` · ${bulkDownload.failed} con error`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cancelar la descarga"
              className="shrink-0 rounded-full bg-[var(--surface-2)] px-3.5 py-2 text-sm font-bold text-[var(--text)]"
              onClick={() => {
                bulkCancelRef.current = true;
              }}
            >
              Cancelar
            </button>
          </div>
          <div
            className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--border)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={bulkDownload.total}
            aria-valuenow={bulkDownload.done + bulkDownload.failed}
          >
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
              style={{
                width: `${bulkDownload.total > 0 ? ((bulkDownload.done + bulkDownload.failed) / bulkDownload.total) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Navegación flotante con el mini-reproductor integrado */}
      <div className="pb-safe pointer-events-none fixed inset-x-3 bottom-0 z-30">
        <div className="pointer-events-auto mx-auto mb-2 max-w-2xl overflow-hidden rounded-[28px] bg-[#161616]/95 text-white shadow-[0_10px_36px_rgba(0,0,0,0.55)] ring-1 ring-white/10 backdrop-blur-xl">
          {current && !playerOpen && (
            <div>
              <div className="flex items-center gap-3 px-3 pb-1.5 pt-2.5">
                <button
                  type="button"
                  aria-label={`Abrir reproductor: ${current.title}`}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => setPlayerOpen(true)}
                >
                  <Artwork track={current} size={44} rounded="rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold leading-tight">
                      {current.title}
                    </span>
                    <span className="block truncate text-sm font-medium text-[var(--dim)]">
                      {current.artist || "Artista desconocido"}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={isPlaying ? "Pausar" : "Reproducir"}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_3px_0_rgba(0,0,0,0.35)] transition active:translate-y-0.5 active:shadow-none"
                  onClick={togglePlay}
                >
                  {loadingId === current.id ? (
                    <span className="spin-slow">
                      <DiscIcon size={27} />
                    </span>
                  ) : isPlaying ? (
                    <PauseIcon size={27} />
                  ) : (
                    <PlayIcon size={27} />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Canción siguiente"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition active:scale-90"
                  onClick={() => next()}
                >
                  <NextIcon size={25} />
                </button>
              </div>
              <div
                className="mx-4 h-[4px] overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-label="Progreso de la canción"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  duration > 0
                    ? Math.round(Math.min(100, (currentTime / duration) * 100))
                    : 0
                }
              >
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                  style={{
                    width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}
          <nav aria-label="Secciones">
            <div className="grid grid-cols-5 px-1 pb-1.5 pt-1">
              {(
                [
                  ["inicio", "Inicio", HomeIcon],
                  ["biblioteca", "Biblioteca", MusicIcon],
                  ["artistas", "Artistas", ArtistIcon],
                  ["listas", "Listas", ListIcon],
                  ["ajustes", "Ajustes", GearIcon],
                ] as [Tab, string, typeof HomeIcon][]
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-label={label}
                  aria-current={tab === value && !inDetail ? "page" : undefined}
                  className={`display flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-extrabold transition active:scale-95 ${
                    tab === value && !inDetail
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "text-[var(--dim)]"
                  }`}
                  onClick={() => {
                    setTab(value);
                    setArtistDetail(null);
                    setAlbumDetail(null);
                    setPlaylistDetail(null);
                    setSmartDetail(null);
                  }}
                >
                  <Icon size={23} />
                  {label}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </div>

      {current && playerOpen && (
        <div
          className="player-in fixed inset-0 z-40 overflow-clip bg-black text-white"
          role="dialog"
          aria-modal="true"
          aria-label={`Reproductor: ${current.title}`}
        >
          {artworkCandidates(current, artworkUrls, artworkSources, online)[0] ? (
            <img
              key={artworkCandidates(current, artworkUrls, artworkSources, online).join("|")}
              src={
                artworkCandidates(current, artworkUrls, artworkSources, online)[0] ??
                ""
              }
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full scale-150 object-cover opacity-55 blur-3xl"
              onError={(e) => {
                const fallback = artworkCandidates(
                  current,
                  artworkUrls,
                  artworkSources,
                  online,
                )[1];
                if (fallback && e.currentTarget.src !== fallback) {
                  e.currentTarget.src = fallback;
                } else {
                  e.currentTarget.style.display = "none";
                }
              }}
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background: `linear-gradient(160deg, hsl(${hueOf(current.artist + current.title)} 65% 30%), #000000 75%)`,
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/70" />

          <div className="pt-safe pb-safe relative mx-auto flex h-full w-full max-w-lg flex-col px-5">
            <div className="flex items-center justify-between py-3">
              <button
                type="button"
                aria-label="Cerrar reproductor"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur"
                onClick={() => setPlayerOpen(false)}
              >
                <ChevronDownIcon size={22} />
              </button>
              <p className="min-w-0 flex-1 truncate px-2 text-center text-sm font-bold uppercase tracking-widest text-white/80">
                {current.album || "Tu biblioteca"}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={
                    sleepEndsAt !== null
                      ? `Temporizador de apagado: quedan ${Math.ceil((sleepRemainingSec ?? 0) / 60)} minutos`
                      : sleepAtTrackEnd
                        ? "Temporizador de apagado: al terminar esta canción"
                        : "Temporizador de apagado"
                  }
                  aria-pressed={sleepEndsAt !== null || sleepAtTrackEnd}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${
                    sleepEndsAt !== null || sleepAtTrackEnd
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "bg-white/15 text-white"
                  }`}
                  onClick={() => setSleepSheetOpen(true)}
                >
                  <ClockIcon size={20} />
                  {sleepRemainingSec !== null && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-[var(--on-accent)]">
                      {Math.ceil(sleepRemainingSec / 60)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Opciones de ${current.title}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur"
                  onClick={() => setMenuTrack(current)}
                >
                  <DotsIcon size={20} />
                </button>
              </div>
            </div>

            {playerPanel === "cover" && (
              <div className="flex flex-1 items-center justify-center py-4">
                <div
                  className={`relative w-full max-w-[340px] transition-transform duration-500 ${
                    isPlaying ? "scale-100" : "scale-[0.94]"
                  }`}
                >
                  {currentArtworkSrc && (
                    <img
                      src={currentArtworkSrc}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full scale-110 rounded-3xl object-cover opacity-60 blur-3xl"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className={`vinyl absolute inset-y-[3%] left-[16%] aspect-square rounded-full transition-transform duration-700 ${
                      isPlaying ? "playing translate-x-[16%]" : "translate-x-[6%]"
                    }`}
                  />
                  <div className="relative w-[88%]">
                    <Artwork track={current} size={340} rounded="rounded-3xl" fluid />
                  </div>
                </div>
              </div>
            )}

            {playerPanel === "lyrics" && (
              <div
                ref={lyricsBoxRef}
                className="lyrics-scroll relative min-h-0 flex-1 overflow-y-auto py-10"
                aria-label="Letra de la canción"
              >
                {lyrics.isPending && (
                  <p className="pt-16 text-center text-lg font-semibold text-white/70">
                    Buscando la letra…
                  </p>
                )}
                {lyrics.isError && (
                  <div className="pt-16 text-center">
                    <p className="text-lg font-semibold text-white/80">
                      No se pudo buscar la letra.
                    </p>
                    <button
                      type="button"
                      className="mt-4 rounded-full bg-white/15 px-5 py-2.5 font-bold backdrop-blur"
                      onClick={() => void lyrics.refetch()}
                    >
                      Reintentar
                    </button>
                  </div>
                )}
                {lyrics.data?.found && (
                  <p className="mb-5 flex justify-center">
                    <span className="sticker px-3 py-1.5 text-xs font-extrabold">
                      <LyricsIcon size={14} />
                      {lyrics.data.fromDevice
                        ? "Letra guardada en tu iPhone · sin conexión"
                        : "Letra guardada para sin conexión"}
                    </span>
                  </p>
                )}
                {lyrics.data && lyricLines.length > 0 && (
                  <div className="space-y-4 px-1">
                    {lyricLines.map((line, i) => (
                      <button
                        key={`${line.time}-${i}`}
                        type="button"
                        data-lyric={i}
                        aria-label={`Ir a: ${line.text}`}
                        className={`lyric-line display block w-full text-left text-[26px] font-extrabold leading-snug transition-all duration-300 ${
                          i === activeLyric
                            ? "text-[var(--accent)]"
                            : i < activeLyric
                              ? "text-white/35"
                              : "text-white/60"
                        }`}
                        onClick={() => {
                          const audio = audioRef.current;
                          if (audio) {
                            audio.currentTime = line.time;
                            setCurrentTime(line.time);
                          }
                        }}
                      >
                        {line.text}
                      </button>
                    ))}
                  </div>
                )}
                {lyrics.data && lyricLines.length === 0 && lyrics.data.plain && (
                  <p className="whitespace-pre-line px-1 text-xl font-bold leading-relaxed text-white/90">
                    {lyrics.data.plain}
                  </p>
                )}
                {lyrics.data && !lyrics.data.found && (
                  <div className="pt-16 text-center">
                    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/12 text-white/80">
                      <LyricsIcon size={30} />
                    </span>
                    <p className="mt-4 text-lg font-bold">Sin letra para esta canción</p>
                    <p className="mx-auto mt-1 max-w-xs text-base text-white/65">
                      {online
                        ? "No aparece en LRCLIB con este título y artista. Si los datos están mal, corrígelos desde el menú «…» y vuelve a intentarlo."
                        : "Esta letra no está guardada en tu iPhone. Con conexión, ábrela una vez o descarga la canción y quedará guardada."}
                    </p>
                    <button
                      type="button"
                      className="mt-5 rounded-full bg-white/15 px-5 py-2.5 font-bold backdrop-blur disabled:opacity-50"
                      disabled={retryLyrics.isPending || !online}
                      onClick={() => retryLyrics.mutate(current.id)}
                    >
                      {retryLyrics.isPending
                        ? "Buscando la letra…"
                        : "Buscar la letra de nuevo"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {playerPanel === "queue" && (
              <div className="min-h-0 flex-1 overflow-y-auto py-2" aria-label="Cola de reproducción">
                <h2 className="mb-2 text-lg font-extrabold">A continuación</h2>
                <div className="space-y-1">
                  {order.map((queueIdx, i) => {
                    const id = queueIds[queueIdx];
                    const t = id !== undefined ? trackById.get(id) : undefined;
                    if (!t) return null;
                    const isCurrent = i === pos;
                    return (
                      <div
                        key={`${t.id}-${i}`}
                        className={`flex items-center gap-1 rounded-2xl px-2 py-2 ${
                          isCurrent ? "bg-white/18" : ""
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={`Reproducir ${t.title}`}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          onClick={() => goToPos(i)}
                        >
                          <Artwork track={t} size={44} rounded="rounded-lg" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-base font-bold">
                              {t.title}
                            </span>
                            <span className="block truncate text-sm text-white/65">
                              {t.artist || "Artista desconocido"}
                            </span>
                          </span>
                          {isCurrent && isPlaying && <EqBars />}
                        </button>
                        {!isCurrent && (
                          <button
                            type="button"
                            aria-label={`Quitar ${t.title} de la cola`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/60 active:bg-white/10"
                            onClick={() => removeFromQueue(i)}
                          >
                            <XIcon size={18} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pb-2 pt-3">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[26px] font-extrabold leading-tight tracking-tight">
                    {current.title}
                  </h2>
                  <p className="flex flex-wrap items-baseline gap-x-1.5 text-lg font-semibold text-white/70">
                    {creditedArtistNames(current.artist, current.title)
                      .length > 0 ? (
                      creditedArtistNames(current.artist, current.title).map(
                        (creditedName, index) => (
                          <span key={creditedName} className="flex items-baseline gap-x-1.5">
                            {index > 0 && <span aria-hidden="true">·</span>}
                            <button
                              type="button"
                              aria-label={`Ir al artista ${creditedName}`}
                              className="underline-offset-4 transition active:text-[var(--accent)] active:underline"
                              onClick={() => {
                                setPlayerOpen(false);
                                openArtist(creditedName);
                              }}
                            >
                              {creditedName}
                            </button>
                          </span>
                        ),
                      )
                    ) : (
                      <span>Artista desconocido</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={current.favorite ? "Quitar de favoritas" : "Añadir a favoritas"}
                  aria-pressed={current.favorite}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full backdrop-blur ${
                    current.favorite
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "bg-white/15 text-white"
                  }`}
                  onClick={() => favorite.mutate(current.id)}
                >
                  {current.favorite ? <HeartFilledIcon size={21} /> : <HeartIcon size={21} />}
                </button>
              </div>

              <div className="mt-3">
                <input
                  type="range"
                  className="seek"
                  aria-label="Posición de la canción"
                  min={0}
                  max={duration > 0 ? duration : 0}
                  step={0.1}
                  value={Math.min(currentTime, duration || currentTime)}
                  style={
                    {
                      "--fill": `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
                    } as CSSProperties
                  }
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCurrentTime(v);
                    const audio = audioRef.current;
                    if (audio && audio.src) audio.currentTime = v;
                    else restoredPositionRef.current = v;
                  }}
                />
                <div className="flex justify-between text-[13px] font-semibold text-white/65">
                  <span>{fmtTime(currentTime)}</span>
                  <span>-{fmtTime(Math.max(0, duration - currentTime))}</span>
                </div>
              </div>

              <div className="mt-1 flex items-center justify-between px-1">
                <button
                  type="button"
                  aria-label={shuffle ? "Desactivar aleatorio" : "Activar aleatorio"}
                  aria-pressed={shuffle}
                  className={`flex h-11 w-11 items-center justify-center rounded-full ${
                    shuffle ? "bg-white/20 text-white" : "text-white/55"
                  }`}
                  onClick={toggleShuffle}
                >
                  <ShuffleIcon size={21} />
                </button>
                <button
                  type="button"
                  aria-label="Canción anterior"
                  className="flex h-14 w-14 items-center justify-center rounded-full text-white active:bg-white/10"
                  onClick={prev}
                >
                  <PrevIcon size={34} />
                </button>
                <button
                  type="button"
                  aria-label={isPlaying ? "Pausar" : "Reproducir"}
                  className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_6px_0_rgba(0,0,0,0.45)] transition active:translate-y-1 active:shadow-none"
                  onClick={togglePlay}
                >
                  {loadingId === current.id ? (
                    <span className="spin-slow">
                      <DiscIcon size={34} />
                    </span>
                  ) : isPlaying ? (
                    <PauseIcon size={34} />
                  ) : (
                    <PlayIcon size={34} />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Canción siguiente"
                  className="flex h-14 w-14 items-center justify-center rounded-full text-white active:bg-white/10"
                  onClick={() => next()}
                >
                  <NextIcon size={34} />
                </button>
                <button
                  type="button"
                  aria-label={
                    repeat === "off"
                      ? "Repetir cola"
                      : repeat === "all"
                        ? "Repetir esta canción"
                        : "No repetir"
                  }
                  aria-pressed={repeat !== "off"}
                  className={`relative flex h-11 w-11 items-center justify-center rounded-full ${
                    repeat !== "off" ? "bg-white/20 text-white" : "text-white/55"
                  }`}
                  onClick={() =>
                    setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"))
                  }
                >
                  <RepeatIcon size={21} />
                  {repeat === "one" && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent)] text-[10px] font-extrabold text-[var(--on-accent)]">
                      1
                    </span>
                  )}
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 pb-2">
                <button
                  type="button"
                  aria-label={
                    downloadedIds.has(current.id)
                      ? "Eliminar descarga"
                      : "Descargar para escuchar sin conexión"
                  }
                  aria-pressed={downloadedIds.has(current.id)}
                  className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold ${
                    downloadedIds.has(current.id)
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "bg-white/15 text-white backdrop-blur"
                  }`}
                  disabled={downloadingId === current.id}
                  onClick={() => void toggleDownload(current)}
                >
                  {downloadingId === current.id ? (
                    <span className="spin-slow">
                      <DiscIcon size={18} />
                    </span>
                  ) : downloadedIds.has(current.id) ? (
                    <CheckIcon size={18} />
                  ) : (
                    <DownloadIcon size={18} />
                  )}
                  {downloadedIds.has(current.id) ? "Descargada" : "Descargar"}
                </button>
                <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-white/12 p-1 backdrop-blur">
                  {(
                    [
                      ["cover", "Portada", DiscIcon],
                      ["lyrics", "Letra", LyricsIcon],
                      ["queue", "Cola", QueueIcon],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={`Ver ${label.toLowerCase()}`}
                      aria-pressed={playerPanel === value}
                      className={`flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-1 text-[13px] font-bold transition active:scale-[0.97] ${
                        playerPanel === value ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-white/80"
                      }`}
                      onClick={() => setPlayerPanel(value)}
                    >
                      <Icon size={17} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {menuTrack && (
        <Sheet title={menuTrack.title} onClose={() => setMenuTrack(null)}>
          <div className="mb-3 flex items-center gap-3 px-1">
            <Artwork track={menuTrack} size={56} />
            <div className="min-w-0">
              <p className="truncate text-base font-bold">{menuTrack.title}</p>
              <p className="truncate text-sm text-[var(--dim)]">
                {menuTrack.artist || "Artista desconocido"}
                {menuTrack.album ? ` · ${menuTrack.album}` : ""}
                {menuTrack.trackNumber > 0
                  ? ` · pista ${menuTrack.trackNumber}`
                  : ""}
              </p>
              <p className="text-xs text-[var(--dim)]">
                {menuTrack.source === "telegram" ? "Desde tu Telegram" : "Subida desde tu iPhone"}
                {menuTrack.sizeBytes > 0 ? ` · ${fmtBytes(menuTrack.sizeBytes)}` : ""}
                {menuTrack.playCount > 0
                  ? ` · ${menuTrack.playCount} ${menuTrack.playCount === 1 ? "reproducción" : "reproducciones"}`
                  : ""}
              </p>
            </div>
          </div>
          <SheetAction
            icon={<PlayIcon size={20} />}
            label="Reproducir ahora"
            onClick={() => {
              const t = menuTrack;
              setMenuTrack(null);
              playFromList(tracks, t);
            }}
          />
          <SheetAction
            icon={<NextIcon size={20} />}
            label="Reproducir siguiente"
            onClick={() => {
              const t = menuTrack;
              setMenuTrack(null);
              addToQueue(t, "next");
            }}
          />
          <SheetAction
            icon={<QueueIcon size={20} />}
            label="Añadir a la cola"
            onClick={() => {
              const t = menuTrack;
              setMenuTrack(null);
              addToQueue(t, "end");
            }}
          />
          <SheetAction
            icon={menuTrack.favorite ? <HeartFilledIcon size={20} /> : <HeartIcon size={20} />}
            label={menuTrack.favorite ? "Quitar de favoritas" : "Añadir a favoritas"}
            onClick={() => {
              favorite.mutate(menuTrack.id);
              setMenuTrack(null);
            }}
          />
          <SheetAction
            icon={<DownloadIcon size={20} />}
            label={
              downloadedIds.has(menuTrack.id)
                ? "Eliminar descarga sin conexión"
                : "Descargar para escuchar sin conexión"
            }
            onClick={() => {
              const t = menuTrack;
              setMenuTrack(null);
              void toggleDownload(t);
            }}
          />
          <SheetAction
            icon={<ListIcon size={20} />}
            label="Añadir a una lista"
            onClick={() => {
              setPickerTrack(menuTrack);
              setMenuTrack(null);
            }}
          />
          {creditedArtistNames(menuTrack.artist, menuTrack.title).map(
            (creditedName) => (
              <SheetAction
                key={creditedName}
                icon={<ArtistIcon size={20} />}
                label={`Ir a ${creditedName}`}
                onClick={() => {
                  setMenuTrack(null);
                  setPlayerOpen(false);
                  openArtist(creditedName);
                }}
              />
            ),
          )}
          <SheetAction
            icon={<EditIcon size={20} />}
            label="Editar título, artista y álbum"
            onClick={() => {
              setEditTrack(menuTrack);
              setMenuTrack(null);
            }}
          />
          <SheetAction
            icon={<ImageIcon size={20} />}
            label="Rehacer portada desde el archivo"
            onClick={() => {
              refreshArtworkMut.mutate(menuTrack.id);
              setMenuTrack(null);
            }}
          />
          <SheetAction
            icon={<TrashIcon size={20} />}
            label="Eliminar de la biblioteca"
            danger
            onClick={() => {
              setConfirmDelete(menuTrack);
              setMenuTrack(null);
            }}
          />
        </Sheet>
      )}

      {sleepSheetOpen && (
        <Sheet title="Temporizador de apagado" onClose={() => setSleepSheetOpen(false)}>
          <p className="px-1 pb-2 text-base text-[var(--dim)]">
            {sleepEndsAt !== null
              ? `La música se pausará en ${fmtTime(sleepRemainingSec ?? 0)}.`
              : sleepAtTrackEnd
                ? "La música se pausará al terminar esta canción."
                : "Elige cuándo quieres que la música se pause sola."}
          </p>
          {(
            [
              [5, "5 minutos"],
              [10, "10 minutos"],
              [15, "15 minutos"],
              [30, "30 minutos"],
              [45, "45 minutos"],
              [60, "1 hora"],
            ] as [number, string][]
          ).map(([minutes, label]) => (
            <SheetAction
              key={minutes}
              icon={<ClockIcon size={20} />}
              label={label}
              onClick={() => {
                setSleepAtTrackEnd(false);
                setSleepEndsAt(Date.now() + minutes * 60 * 1000);
                setSleepSheetOpen(false);
                setNotice(`Temporizador: la música se pausará en ${label}.`);
              }}
            />
          ))}
          <SheetAction
            icon={<DiscIcon size={20} />}
            label="Al terminar esta canción"
            onClick={() => {
              setSleepEndsAt(null);
              setSleepAtTrackEnd(true);
              setSleepSheetOpen(false);
              setNotice("Temporizador: pausa al terminar esta canción.");
            }}
          />
          {(sleepEndsAt !== null || sleepAtTrackEnd) && (
            <SheetAction
              icon={<XIcon size={20} />}
              label="Desactivar temporizador"
              danger
              onClick={() => {
                setSleepEndsAt(null);
                setSleepAtTrackEnd(false);
                setSleepSheetOpen(false);
                setNotice("Temporizador desactivado.");
              }}
            />
          )}
        </Sheet>
      )}

      {pickerTrack && (
        <PlaylistPicker
          track={pickerTrack}
          playlists={playlists}
          onClose={() => setPickerTrack(null)}
          onDone={(msg) => {
            setPickerTrack(null);
            setNotice(msg);
            void invalidate();
          }}
          onError={setNotice}
        />
      )}

      {editTrack && (
        <EditTrackSheet
          track={editTrack}
          onClose={() => setEditTrack(null)}
          onDone={() => {
            setEditTrack(null);
            setNotice("Datos actualizados. Portada y letra se buscarán de nuevo.");
            void invalidate();
            void queryClient.invalidateQueries({ queryKey: ["lyrics"] });
          }}
          onError={setNotice}
        />
      )}

      {createPlaylistOpen && (
        <CreatePlaylistSheet
          onClose={() => setCreatePlaylistOpen(false)}
          onDone={(name) => {
            setCreatePlaylistOpen(false);
            setNotice(`Lista «${name}» creada.`);
            void invalidate();
          }}
          onError={setNotice}
        />
      )}

      {confirmRemoveDownloads && (
        <Sheet
          title="Eliminar descargas"
          onClose={() => setConfirmRemoveDownloads(null)}
        >
          <p className="px-1 text-base leading-relaxed text-[var(--dim)]">
            Se borrarán de este iPhone las descargas de{" "}
            {confirmRemoveDownloads.label} (
            {
              confirmRemoveDownloads.list.filter((t) => downloadedIds.has(t.id))
                .length
            }{" "}
            canciones). Seguirán en tu biblioteca y podrás volver a
            descargarlas cuando quieras.
          </p>
          <button
            type="button"
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-5 py-3 text-base font-bold text-white"
            onClick={() => {
              const { list, label } = confirmRemoveDownloads;
              setConfirmRemoveDownloads(null);
              void removeDownloads(list, label);
            }}
          >
            <TrashIcon size={18} /> Eliminar descargas
          </button>
          <button
            type="button"
            className={`${ghostBtn} mt-3 w-full`}
            onClick={() => setConfirmRemoveDownloads(null)}
          >
            Cancelar
          </button>
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet title="Eliminar canción" onClose={() => setConfirmDelete(null)}>
          <p className="px-1 text-base leading-relaxed text-[var(--dim)]">
            «{confirmDelete.title}» saldrá de tu biblioteca y se borrará su
            descarga de este iPhone. El archivo seguirá en tu Telegram, así que
            podrás volver a sincronizarlo si lo reenvías a tu canal.
          </p>
          <button
            type="button"
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-5 py-3 text-base font-bold text-white disabled:opacity-50"
            disabled={deleteTrackMut.isPending}
            onClick={() => deleteTrackMut.mutate(confirmDelete.id)}
          >
            <TrashIcon size={18} /> Eliminar
          </button>
          <button
            type="button"
            className={`${ghostBtn} mt-3 w-full`}
            onClick={() => setConfirmDelete(null)}
          >
            Cancelar
          </button>
        </Sheet>
      )}
    </div>
    </LocalImagesContext.Provider>
  );
}

function ConnectCard({
  onConnected,
  onError,
}: {
  onConnected: (username: string) => void;
  onError: (msg: string) => void;
}) {
  const [token, setToken] = useState("");
  const [showSteps, setShowSteps] = useState(true);
  const connect = useMutation({
    mutationFn: (value: string) => api.connectBot({ token: value }),
    onSuccess: (r) => {
      setToken("");
      onConnected(r.botUsername);
    },
    onError: (e) =>
      onError(
        e instanceof Error
          ? `Telegram rechazó el token: ${e.message}`
          : "No se pudo conectar el bot.",
      ),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = token.trim();
    if (value.length < 20) {
      onError("Pega el token completo que te dio BotFather (algo como 123456789:AAE…).");
      return;
    }
    connect.mutate(value);
  };

  return (
    <div className="mt-5 overflow-hidden rounded-3xl bg-[var(--surface)] ring-1 ring-[var(--border)]/70">
      <div
        className="px-5 py-5 text-[var(--on-accent)]"
        style={{
          background:
            "linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 55%, #000000))",
        }}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--on-accent)]/15">
          <SendIcon size={24} />
        </span>
        <h2 className="display mt-3 text-[24px] font-extrabold leading-tight">
          Conecta tu bot de Telegram
        </h2>
        <p className="mt-1 text-base leading-relaxed opacity-85">
          Tu música vive en tu canal privado y suena aquí en streaming, en casa
          con wifi o fuera con datos. Sin PC encendido y sin ocupar espacio.
        </p>
      </div>
      <div className="px-5 py-5">
        <button
          type="button"
          aria-expanded={showSteps}
          className="flex w-full items-center justify-between text-base font-bold text-[var(--text)]"
          onClick={() => setShowSteps((s) => !s)}
        >
          Cómo se hace (2 minutos)
          <span className={showSteps ? "rotate-180 transition-transform" : "transition-transform"}>
            <ChevronDownIcon size={20} />
          </span>
        </button>
        {showSteps && (
          <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-base leading-relaxed text-[var(--dim)]">
            <li>
              En Telegram, abre{" "}
              <a
                href="https://t.me/BotFather"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[var(--accent)] underline"
              >
                @BotFather
              </a>{" "}
              y envía <strong className="text-[var(--text)]">/newbot</strong>. Ponle
              un nombre (p. ej. «Mi música») y un usuario terminado en{" "}
              <em>bot</em>. Te dará un <strong className="text-[var(--text)]">token</strong>.
            </li>
            <li>
              Crea un <strong className="text-[var(--text)]">canal privado</strong>{" "}
              en Telegram (o usa uno que ya tengas) y añade tu bot como{" "}
              <strong className="text-[var(--text)]">administrador</strong>.
            </li>
            <li>Pega el token aquí abajo y conecta.</li>
            <li>
              Reenvía tu música al canal (o envíasela al bot en su chat) y pulsa{" "}
              <strong className="text-[var(--text)]">Sincronizar</strong>. El bot
              solo ve mensajes nuevos desde que lo añadiste, así que reenvía
              también lo que ya tuvieras en el canal.
            </li>
          </ol>
        )}
        <form onSubmit={submit} className="mt-4">
          <label htmlFor="bot-token" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
            Token de tu bot
          </label>
          <input
            {...FIELDS.connectBot.token}
            id="bot-token"
            type="password"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="123456789:AAE…"
            className={inputCls}
          />
          <button
            type="submit"
            className={`${primaryBtn} mt-3 w-full`}
            disabled={connect.isPending || token.trim().length === 0}
          >
            <SendIcon size={18} />
            {connect.isPending ? "Comprobando con Telegram…" : "Conectar bot"}
          </button>
          <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
            El token se guarda solo en el servidor de esta app y nunca se muestra
            ni viaja en enlaces. Archivos de hasta 20 MB por canción (MP3/AAC
            perfectos).
          </p>
        </form>
      </div>
    </div>
  );
}

// Foto original del artista: primero la copia guardada en el iPhone
// si es la misma foto que la del servidor (sin conexión se ve igual);
// si la foto cambió, con red manda la nueva y de paso se guarda. Sin
// foto, la portada de una de sus canciones.
function useArtistPhotoCandidates(
  name: string,
  photoUrl: string | null,
): string[] {
  const { photoUrls, photoSources, online, cachePhoto } =
    useContext(LocalImagesContext);
  useEffect(() => {
    if (photoUrl && online) cachePhoto(name, photoUrl);
  }, [name, photoUrl, online, cachePhoto]);
  return artistPhotoCandidates(name, photoUrl, photoUrls, photoSources, online);
}

function ArtistAvatar({
  name,
  cover,
  photoUrl,
}: {
  name: string;
  cover: Track;
  photoUrl: string | null;
}) {
  const candidates = useArtistPhotoCandidates(name, photoUrl);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const candidatesKey = candidates.join("|");
  useEffect(() => setCandidateIdx(0), [candidatesKey]);
  const src = candidates[candidateIdx];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={54}
        height={54}
        className="h-[54px] w-[54px] shrink-0 rounded-full object-cover shadow-lg shadow-black/50 ring-1 ring-white/15"
        loading="lazy"
        onError={() => setCandidateIdx((i) => i + 1)}
      />
    );
  }
  return <Artwork track={cover} size={54} rounded="rounded-full" />;
}

function ArtistHeader({
  name,
  tracks,
  profile,
  subtitle,
}: {
  name: string;
  tracks: Track[];
  profile: ArtistProfile | undefined;
  subtitle?: string;
}) {
  const candidates = useArtistPhotoCandidates(name, profile?.photoUrl ?? null);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const candidatesKey = candidates.join("|");
  useEffect(() => setCandidateIdx(0), [candidatesKey]);
  const photoSrc = candidates[candidateIdx];
  const cover = tracks.find((t) => t.artworkUrl) ?? tracks[0];
  const coverSrc = useArtworkSrc(cover ?? { id: -1, artworkUrl: null });
  const hue = hueOf(name);
  const facts = profile?.genre ?? "";
  return (
    <div className="relative mb-5 overflow-hidden rounded-3xl shadow-lg shadow-black/50 ring-1 ring-white/15">
      {photoSrc ? (
        <img
          src={photoSrc}
          alt={`Foto de ${name}`}
          className="h-72 w-full object-cover object-[center_18%]"
          onError={() => setCandidateIdx((i) => i + 1)}
        />
      ) : coverSrc ? (
        <img
          src={coverSrc}
          alt=""
          aria-hidden="true"
          className="h-72 w-full scale-110 object-cover blur-[2px]"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-72 w-full items-center justify-center text-white"
          style={{
            background: `linear-gradient(150deg, hsl(${hue} 70% 48%), hsl(${(hue + 60) % 360} 75% 32%))`,
          }}
        >
          <ArtistIcon size={72} />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5 text-white">
        <h1 className="display text-[34px] font-extrabold leading-tight tracking-tight">{name}</h1>
        {facts && (
          <p className="mt-0.5 text-[15px] font-semibold text-white/85">{facts}</p>
        )}
        <p className="mt-0.5 text-[15px] font-semibold text-white/70">
          {subtitle ??
            `${tracks.length} ${tracks.length === 1 ? "canción" : "canciones"} en tu biblioteca`}
        </p>
      </div>
    </div>
  );
}

function PlaylistPicker({
  track,
  playlists,
  onClose,
  onDone,
  onError,
}: {
  track: Track;
  playlists: Playlist[];
  onClose: () => void;
  onDone: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [newName, setNewName] = useState("");
  const add = useMutation({
    mutationFn: (playlistId: number) =>
      api.addToPlaylist({ playlistId, trackId: track.id }),
    onSuccess: (_r, playlistId) => {
      const pl = playlists.find((p) => p.id === playlistId);
      onDone(`«${track.title}» añadida a ${pl ? `«${pl.name}»` : "la lista"}.`);
    },
    onError: () => onError("No se pudo añadir a la lista."),
  });
  const createAndAdd = useMutation({
    mutationFn: async (name: string) => {
      const { id } = await api.createPlaylist({ name });
      await api.addToPlaylist({ playlistId: id, trackId: track.id });
      return name;
    },
    onSuccess: (name) => onDone(`Lista «${name}» creada con «${track.title}».`),
    onError: () => onError("No se pudo crear la lista."),
  });

  return (
    <Sheet title="Añadir a una lista" onClose={onClose}>
      {playlists.length === 0 && (
        <p className="px-1 pb-2 text-base text-[var(--dim)]">
          Aún no tienes listas. Crea la primera aquí:
        </p>
      )}
      {playlists.map((pl) => {
        const already = pl.trackIds.includes(track.id);
        return (
          <button
            key={pl.id}
            type="button"
            disabled={already || add.isPending}
            aria-label={`Añadir a ${pl.name}`}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left active:bg-[var(--surface-2)] disabled:opacity-50"
            onClick={() => add.mutate(pl.id)}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <ListIcon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold">{pl.name}</span>
              <span className="block text-sm text-[var(--dim)]">
                {already
                  ? "Ya está en esta lista"
                  : `${pl.trackIds.length} ${pl.trackIds.length === 1 ? "canción" : "canciones"}`}
              </span>
            </span>
            {already && <CheckIcon size={20} />}
          </button>
        );
      })}
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name) {
            onError("Ponle un nombre a la lista.");
            return;
          }
          createAndAdd.mutate(name);
        }}
      >
        <label className="sr-only" htmlFor="new-playlist-name">
          Nombre de la nueva lista
        </label>
        <input
          {...FIELDS.createPlaylist.name}
          id="new-playlist-name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nueva lista…"
          className={inputCls}
        />
        <button
          type="submit"
          aria-label="Crear lista y añadir canción"
          className="flex shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] px-4 font-bold text-[var(--on-accent)] disabled:opacity-50"
          disabled={createAndAdd.isPending || newName.trim().length === 0}
        >
          <PlusIcon size={20} />
        </button>
      </form>
    </Sheet>
  );
}

function EditTrackSheet({
  track,
  onClose,
  onDone,
  onError,
}: {
  track: Track;
  onClose: () => void;
  onDone: () => void;
  onError: (msg: string) => void;
}) {
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album);
  const [trackNumber, setTrackNumber] = useState(
    track.trackNumber > 0 ? String(track.trackNumber) : "",
  );
  const save = useMutation({
    mutationFn: () =>
      api.updateTrackMeta({
        trackId: track.id,
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim(),
        trackNumber: Math.max(
          0,
          Math.min(999, Number.parseInt(trackNumber, 10) || 0),
        ),
      }),
    onSuccess: onDone,
    onError: (e) =>
      onError(e instanceof Error ? e.message : "No se pudieron guardar los datos."),
  });

  return (
    <Sheet title="Editar canción" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) {
            onError("El título no puede quedar vacío.");
            return;
          }
          save.mutate();
        }}
        className="space-y-4"
      >
        <div>
          <label htmlFor="edit-title" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
            Título
          </label>
          <input
            {...FIELDS.updateTrackMeta.title}
            id="edit-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="edit-artist" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
            Artista
          </label>
          <input
            {...FIELDS.updateTrackMeta.artist}
            id="edit-artist"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder="Nombre del artista"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="edit-album" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
            Álbum
          </label>
          <input
            {...FIELDS.updateTrackMeta.album}
            id="edit-album"
            value={album}
            onChange={(e) => setAlbum(e.target.value)}
            placeholder="Nombre del álbum"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="edit-track-number" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
            Número de pista en el álbum
          </label>
          <input
            {...FIELDS.updateTrackMeta.trackNumber}
            id="edit-track-number"
            inputMode="numeric"
            value={trackNumber}
            onChange={(e) => setTrackNumber(e.target.value)}
            placeholder="Ej.: 3"
            className={inputCls}
          />
        </div>
        <p className="text-sm leading-relaxed text-[var(--dim)]">
          Al guardar se buscarán de nuevo la portada y la letra con estos datos.
          El archivo en tu Telegram no se toca.
        </p>
        <button type="submit" className={`${primaryBtn} w-full`} disabled={save.isPending}>
          <CheckIcon size={18} />
          {save.isPending ? "Guardando…" : "Guardar"}
        </button>
      </form>
    </Sheet>
  );
}

function CreatePlaylistSheet({
  onClose,
  onDone,
  onError,
}: {
  onClose: () => void;
  onDone: (name: string) => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: (value: string) => api.createPlaylist({ name: value }),
    onSuccess: (_r, value) => onDone(value),
    onError: () => onError("No se pudo crear la lista."),
  });
  return (
    <Sheet title="Nueva lista" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = name.trim();
          if (!value) {
            onError("Ponle un nombre a la lista.");
            return;
          }
          create.mutate(value);
        }}
      >
        <label htmlFor="playlist-name" className="mb-1.5 block text-sm font-bold text-[var(--dim)]">
          Nombre
        </label>
        <input
          {...FIELDS.createPlaylist.name}
          id="playlist-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Entrenar, conducir, domingo…"
          className={inputCls}
          autoFocus
        />
        <button
          type="submit"
          className={`${primaryBtn} mt-4 w-full`}
          disabled={create.isPending || name.trim().length === 0}
        >
          <PlusIcon size={18} />
          {create.isPending ? "Creando…" : "Crear lista"}
        </button>
      </form>
    </Sheet>
  );
}
