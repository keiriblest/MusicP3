<p align="center">
  <img src="docs/social-preview.png" alt="MusicP3 — tu música de Telegram, sin servidor" width="100%">
</p>

# MusicP3 — tu música de Telegram, sin servidor

**[Abrir MusicP3](https://keiriblest.github.io/MusicP3/)** · [Guía paso a paso](docs/GUIA-PARA-KEIRI.md) · [Historial de cambios](CHANGELOG.md)

MusicP3 es un reproductor personal: tu biblioteca vive en **tu canal privado de
Telegram**, servida por **tu propio bot**, y suena en tu iPhone, Android o PC
como una app con icono pequeño.

Esta es la versión **solo-cliente** para GitHub Pages:

- Cualquiera abre la página, pega el token de **su** bot y carga **su** música.
- El token y todos los datos (biblioteca, favoritas, listas, letras, descargas,
  ajustes) quedan **solo en ese dispositivo** (IndexedDB del navegador).
- **No hay servidor propio**: el navegador habla directamente con Telegram,
  Deezer, Cover Art Archive, iTunes Search y LRCLIB. Nadie custodia tokens ni música de nadie.
- Gratis de verdad: GitHub Pages sirve los archivos estáticos con HTTPS.

## Cómo usarla

1. Abre MusicP3 en Safari (iPhone) o Chrome (Android), **no** dentro del
   navegador interno de Instagram, Telegram u otra app.
2. **Instala primero el icono**: iPhone, Safari → Compartir → **Añadir a
   pantalla de inicio**; Android/Chrome, menú ⋮ → **Instalar app**. Abre
   MusicP3 desde ese icono antes de pegar el token: el navegador y la app
   instalada pueden guardar los datos por separado.
3. En Telegram, habla con **@BotFather**, envía `/newbot` y guarda el token.
4. Crea un **canal privado** y añade tu bot como **administrador**.
5. Sube o **reenvía tu música al canal**. El bot solo ve mensajes que lleguen
   después de ser administrador: la música anterior hay que reenviarla una vez.
   Cada archivo debe pesar **20 MB o menos** (límite de la Bot API pública).
6. Ya en la app instalada, pega tu token y sincroniza.
7. **Relay propio v4 (opcional, recomendado)**: en Ajustes crea gratis tu
   Cloudflare Worker para descargas fiables y artistas de Apple Music. Sin
   relay suena en streaming, pero la descarga offline en iPhone puede no ser
   fiable y la foto de artista viene de Deezer.

Compartir MusicP3 es compartir solo el enlace público: no lleva token,
biblioteca ni ajustes. Cada persona conecta su propio bot y su propio relay.

### Varios dispositivos

Usa **un bot por dispositivo**, todos administradores del mismo canal. Si dos
aparatos sincronizan con el mismo bot, se roban las canciones nuevas entre sí
(la cola de actualizaciones del bot se consume una sola vez). Lo mismo pasa si
otro servidor (por ejemplo otra copia de MusicP3) sincroniza con ese bot.

## Qué incluye

- Inicio limpio con «Seguir escuchando», Mix del día compacto, añadidas hace
  poco, álbumes y más escuchadas. **Novedades** solo aparece si hay lanzamientos
  disponibles; **Pendientes** queda abajo, sin avisos que ensucien la pantalla.
  Biblioteca, álbumes en orden de pista, artistas **incluidos los de featuring**
  con ficha propia y buscador insensible a acentos.
- Favoritas, listas propias editables (renombrar, duplicar, reordenar y
  quitar canciones) y listas inteligentes (Mix del día, Más escuchadas,
  Sin escuchar, Añadidas hace poco, Colaboraciones). Estadísticas de biblioteca.
- Reproductor minimalista con portada centrada —sin disco detrás—, recuadro de
  letra ampliable a pantalla completa, cola editable desde el botón de tres
  rayitas, controles simétricos con play en el centro exacto, «reproducir
  siguiente», aleatorio, repetición, temporizador integrado en los tres puntitos
  y controles de pantalla de bloqueo (Media Session).
- **Portadas**: orden manual > incrustada legible > **Deezer** (JSONP, funciona
  en iOS) > Cover Art Archive (MusicBrainz, con reintento ante 503) > iTunes
  (solo fuera de iOS: dentro redirige a `musics://` y muere). Nunca la
  miniatura de Telegram. Honesto: Telegram no deja **leer** los bytes del
  archivo desde el navegador (CORS) —el `<audio>` sí lo reproduce—, así que
  sin proxy propio la incrustada queda pendiente y manda la externa; con tu
  proxy (abajo) se extrae de verdad (MP3/FLAC/M4A/Ogg/WAV). MusicHoarders no
  permite automatizar su buscador: menú de la canción → abrirlo prellenado y
  subir la elegida como manual. En Ajustes, «Buscar portadas en Deezer, Cover
  Art Archive e iTunes» con conteos por fuente y diagnóstico copiable.
- **Navegación**: cinco pestañas —Inicio, Biblioteca, Descubrir, Listas y Más—,
  botón «Volver» claro en el reproductor y en cada detalle, y el botón/gesto
  atrás de Android y del navegador regresa a la pantalla anterior conservando
  el scroll. Iconos SVG propios y diseño adaptable a móvil, tablet y PC
  (barra lateral y reproductor a dos columnas en pantallas anchas; teclado:
  espacio, flechas, N/P, Escape).
- **Artistas**: con tu **relay v4**, género, biografía y foto oficial 1200 de
  **Apple Music** para principales y featuring, cruzando tus canciones y
  álbumes para no poner homónimos; foto y ficha quedan guardadas sin conexión
  y se reintentan a los 14 días si Apple no tenía foto/biografía. **Deezer**
  queda de respaldo si Apple no tiene foto, tu relay es v1 o Apple bloquea.
  La foto que subas a mano **manda siempre**. Nada de Wikipedia.
- **Letras** sincronizadas de LRCLIB, guardadas en el dispositivo al descargar,
  sobre fondo negro puro y sin segundos junto a las líneas: la frase activa
  entera se destaca de golpe y salta de trozo en trozo según el tiempo,
  estilo Spotify, sin relleno progresivo. Toca una línea para saltar a ese
  momento; si te alejas leyendo, no te baja solo («Seguir letra» para volver).
- **Sin conexión, honesto**: Telegram no permite leer los bytes del archivo
  desde el navegador (CORS). Sin relay, «Descargar» guarda una respuesta
  opaca que puede verificar metadatos y aun así Safari puede no servirla
  offline: **no es fiable** y la app lo dice, guardando el MediaError real en
  el diagnóstico. El camino fiable es **tu relay propio gratuito** de
  Cloudflare Worker: Ajustes → «Tu relay propio: descargas y artistas» trae
  pasos numerados para crear o actualizar el worker, botón para copiar el
  código v4 completo, enlace a dash.cloudflare.com y botón «Probar y guardar
  relay» (health con versión/capacidades, CORS y Range sin token). Con relay,
  la descarga es legible por trozos, verificada por bytes, queda como blob
  offline, la portada incrustada se extrae y las opacas anteriores se migran.
  El endpoint de artistas solo acepta nombre/canciones/álbumes, valida el id
  o URL de Apple, limita abuso y solo consulta `itunes.apple.com` y
  `music.apple.com`: **no recibe token**. El relay v4 añade catálogo Apple,
  metadatos de enlaces Spotify/YouTube/Apple y novedades de artistas, con
  parámetros cerrados y hosts fijos. Tu token solo va a Telegram y a tu
  worker en la ruta de archivos; nunca uses el de otra persona. Plantilla en
  `docs/worker.js`.
- **Descubrir y conseguir canciones**: pestaña Descubrir para buscar
  canciones/álbumes en Deezer y Apple Music (Apple vía tu relay v4), ver
  portada/artista/álbum/duración, escuchar solo la preview oficial de unos
  30 segundos, abrir en la plataforma y guardar Pendientes/deseadas. También
  acepta enlaces de Spotify, YouTube y Apple Music: el relay v4 lee
  metadatos con oEmbed oficial o la página de Apple, con lista blanca y sin
  token. «Novedades de mis artistas» comprueba lanzamientos recientes al
  abrir y manualmente, sin repetir avisos. Una pendiente se enlaza y sale
  sola cuando entra una coincidencia por título/artista/duración al
  sincronizar tu canal o subir tu archivo. **Nunca** descarga canciones
  completas de Spotify, Apple, YouTube o Deezer ni integra bots de terceros.
  Opcionalmente puedes escribir en Ajustes → Conexión el @usuario de un bot
  inline elegido por ti y el enlace o @usuario de tu canal: «Preguntar a
  Telegram» en Pendientes copia la consulta `@bot artista - canción` y abre
  tu canal (no el bot); tú la pegas allí, eliges el resultado y sincronizas.
  MusicP3 no recomienda ningún bot ni automatiza la descarga.
- Fondo negro con color de detalles configurable en Ajustes.
- **Copia de seguridad** exportable/importable (biblioteca, favoritas, listas y
  ajustes). El token **no** va incluido salvo que lo pidas expresamente. Al
  importar, el archivo se valida y sanea; si trae un relay o un token, solo
  entran con confirmación explícita separada para cada uno.
- Desconectar el bot o borrar todos los datos locales desde Ajustes.

## Publicar tu propia copia en GitHub Pages

1. Sube estos archivos a la raíz de tu repositorio (rama `main`), incluido el
   archivo vacío `.nojekyll`: le dice a GitHub que sirva los archivos tal cual,
   sin procesarlos con Jekyll (sin él, la primera publicación puede tardar
   mucho o quedarse en 404).
2. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from
   a branch**, rama `main`, carpeta `/ (root)`, y guarda.
3. La app queda en `https://TU_USUARIO.github.io/TU_REPO/`. Ojo: la dirección
   respeta las mayúsculas del nombre del repositorio (si el repo se llama
   `MusicP3`, la URL es `.../MusicP3/`, y en minúsculas da 404).
4. La app usa rutas relativas: funciona igual en una subcarpeta, en la raíz de
   un dominio propio o en local (`npm run serve`).

## Límites honestos

- Solo sincroniza y enriquece **con la app abierta** (no hay servidor que
  trabaje en segundo plano). La primera sincronización de cientos de canciones
  tarda un rato con la app abierta; luego es incremental.
- Si borras la app o el navegador limpia sus datos, la biblioteca local se
  pierde: exporta una copia de vez en cuando. La música sigue en tu canal;
  reenviándola vuelve a entrar.
- Las descargas ocupan espacio en tu dispositivo y no viajan en la copia de
  seguridad (se vuelven a bajar de Telegram).
- La foto/biografía oficial de Apple Music se lee mediante tu relay propio
  porque Apple bloquea esa página desde el navegador. Si Apple cambia o
  bloquea su página, la ficha degrada a Deezer/manual sin borrar lo guardado;
  no es una API oficial garantizada.

## Desarrollo

Sin dependencias ni build: HTML, CSS y JavaScript vanilla.

```sh
npm test        # tests de lógica + sintaxis
npm run serve   # http://localhost:8080
```

Licencia MIT. MusicP3 no está afiliado a Telegram ni a Apple.

El historial completo de versiones está en [CHANGELOG.md](CHANGELOG.md).
