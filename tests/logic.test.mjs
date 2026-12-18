import { createRequire } from "node:module";
import assert from "node:assert";
const L = createRequire(import.meta.url)("../logic.js");

// buscador sin acentos
assert.equal(L.normalize("CÓMO ESTÁS?"), "como estas?");
// artistas y featuring
assert.deepEqual(L.parseArtists("Delaossa & Quevedo feat. Bigla The kid"),
  ["Delaossa", "Quevedo", "Bigla The kid"]);
assert.equal(L.primaryArtist("Marc Segui & Barry B"), "Marc Segui");
// letras sincronizadas
assert.deepEqual(L.parseLrc("[00:01.50]hola\n[01:02]mundo"),
  [{ t: 1.5, text: "hola" }, { t: 62, text: "mundo" }]);
// clasificación de mensajes del canal
const post = (audio) => ({ message_id: 7, date: 1700000000, chat: { id: -1001 }, audio });
const ok = L.classifyChannelPost(post({ file_id: "F1", file_unique_id: "U1", title: "Tema", performer: "Artista", duration: 200, file_size: 5000000 }), new Set());
assert.equal(ok.kind, "track"); assert.equal(ok.track.title, "Tema");
assert.equal(L.classifyChannelPost(post({ file_id: "F1", file_unique_id: "U1", file_size: 10 }), new Set(["U1"])).kind, "duplicate");
assert.equal(L.classifyChannelPost(post({ file_id: "F2", file_unique_id: "U2", file_size: 21 * 1024 * 1024 }), new Set()).kind, "tooLarge");
assert.equal(L.classifyChannelPost({ message_id: 1, text: "hola" }, new Set()).kind, "ignored");
const doc = L.classifyChannelPost({ message_id: 2, document: { file_id: "F3", file_unique_id: "U3", file_name: "Artista - Tema.mp3", mime_type: "audio/mpeg", file_size: 100 } }, new Set());
assert.equal(doc.track.artist, "Artista"); assert.equal(doc.track.title, "Tema");
// listas inteligentes
const tracks = [
  { id: "a", artist: "Uno", playCount: 5, addedAt: 3 },
  { id: "b", artist: "Uno & Dos", playCount: 0, addedAt: 2 },
  { id: "c", artist: "Tres", playCount: 1, addedAt: 1 },
];
const smart = Object.fromEntries(L.smartLists(tracks, 1700000000000).map((p) => [p.id, p.trackIds]));
assert.deepEqual(smart["smart-top"], ["a", "c"]);
assert.deepEqual(smart["smart-never"], ["b"]);
assert.deepEqual(smart["smart-collab"], ["b"]);
// exportación sin token por defecto
const state = { tracks: [], playlists: [], artists: [], settings: {}, token: "SECRETO" };
assert.equal("token" in L.buildExport(state, false), false);
assert.equal(L.buildExport(state, true).token, "SECRETO");
assert.throws(() => L.validateImport({ app: "otra" }));
console.log("logic tests OK");
