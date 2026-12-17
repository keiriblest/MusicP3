# MusicP3 🎧

**Tu música, en tu Telegram, sonando en tu iPhone como una app.**

MusicP3 es un reproductor de música personal, **autoalojado y de código abierto**.
Tu biblioteca vive en tu canal privado de Telegram; MusicP3 la sincroniza a través
de **tu propio bot**, la reproduce en streaming con caché, y te deja descargar lo
que quieras para escuchar sin conexión. Se instala en la pantalla de inicio como
una app más: icono pequeño, pantalla completa, sin barra del navegador.

Sin cuentas, sin suscripciones y sin que nadie custodie tu música ni tu token:
cada persona despliega **su propia instancia** y conecta **su propio bot**.

## Qué hace

- 📚 **Biblioteca completa**: canciones, álbumes en su orden original, artistas
  (incluidos los que solo aparecen en *featuring*), buscador sin acentos,
  favoritas y listas propias.
- 🎨 **Portadas de verdad**: primero la incrustada en tu archivo; solo si no trae
  ninguna se busca fuera. Foto oficial y ficha de artista desde Apple Music,
  identificando a cada artista cruzando tus canciones con su catálogo para no
  confundirlo con un homónimo (y foto subida a mano si prefieres la tuya).
- 🎤 **Letras sincronizadas** que se iluminan al ritmo de la canción, también
  sin conexión en lo descargado.
- 📥 **Sin conexión de verdad**: descarga una canción, un álbum, una lista, un
  artista o toda la biblioteca; la app abre sin red con tu biblioteca guardada.
- ✨ **Listas inteligentes**: Mix del día, Más escuchadas, Sin escuchar,
  Añadidas hace poco y Colaboraciones, más tus números de biblioteca.
- 🎛️ Reproductor con cola editable, aleatorio, repetición, temporizador de
  apagado, controles en pantalla de bloqueo y AirPods, y color de detalles a
  tu gusto sobre fondo negro.
- 🔒 **Contraseña de acceso** para tu instancia y token del bot guardado solo
  en tu servidor, nunca en el navegador ni en enlaces.

## Cómo funciona

```
Tu canal privado de Telegram ──(tu bot, administrador del canal)──▶ Tu servidor MusicP3
                                                                      │  SQLite + archivos
Tu iPhone (app instalada) ◀────────────── HTTPS ──────────────────────┘
```

- El bot solo ve mensajes **posteriores** a ser administrador del canal: la
  música anterior hay que reenviarla al canal una vez para que entre.
- La Bot API de Telegram entrega archivos de **20 MB o menos**: MP3 y AAC
  perfectos; FLAC grandes quedan fuera.
- También puedes enviarle canciones directamente al bot en su chat, o subir
  archivos desde el propio teléfono.
- La primera vez que suena una canción se guarda en la caché de tu servidor;
  en el teléfono queda en caché temporal y, si la descargas, para siempre.

## Instalarla como app en el iPhone

1. Despliega tu instancia (abajo) y abre su dirección **en Safari**.
2. Toca **Compartir → Añadir a pantalla de inicio**.
3. Queda el icono de MusicP3, como cualquier app. Al tocarlo abre tu
   reproductor a pantalla completa.

En Android/Chrome: menú ⋮ → **Instalar aplicación**.

> Hace falta HTTPS para instalarla y para el modo sin conexión. Los
> alojamientos de abajo lo dan automáticamente.

## Desplegar tu instancia

Necesitas dos cosas: un sitio donde correr el servidor con un **volumen
persistente** para los datos (base de datos y archivos), y tu bot de Telegram.

### Opción A: Docker (VPS, servidor en casa, NAS…)

```bash
git clone https://github.com/keiriblest/musicp3.git
cd musicp3
cp .env.example .env   # edita APP_PASSWORD y, si quieres, TELEGRAM_BOT_TOKEN
docker compose up -d --build
```

Abre `http://localhost:3000`. Para usarla desde el iPhone fuera de casa ponla
detrás de un proxy con HTTPS (Caddy, Traefik, Cloudflare Tunnel…).

### Opción B: Fly.io (con volumen)

```bash
fly launch --copy-config --name mi-musicp3   # usa el fly.toml del proyecto
fly volumes create musicp3_data --size 3
fly secrets set APP_PASSWORD="tu-contraseña" TELEGRAM_BOT_TOKEN="tu-token"
fly deploy
```

### Opción C: Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/keiriblest/musicp3)

El `render.yaml` del proyecto crea el servicio con disco persistente en
`/data`. Render te pedirá `APP_PASSWORD` (y opcionalmente
`TELEGRAM_BOT_TOKEN`) al desplegar. Ojo: el disco persistente no está en el
plan gratuito; sin él, la biblioteca se pierde en cada redespliegue.

### Opción D: Railway

Crea un proyecto desde este repositorio (Railway detecta el `Dockerfile`),
añade un **volumen** montado en `/data` y define las variables `APP_PASSWORD`
y `TELEGRAM_BOT_TOKEN` en *Variables*. Genera un dominio en *Settings →
Networking*.

### Sin Docker, en local

Requiere [Bun](https://bun.sh) ≥ 1.2:

```bash
bun install
bun run build
APP_PASSWORD="tu-contraseña" bun run start
```

## Crear tu bot de Telegram

1. En Telegram, habla con [@BotFather](https://t.me/BotFather) y envía
   `/newbot`. Elige un nombre (p. ej. «Mi música») y un usuario terminado
   en `bot`.
2. BotFather te da un **token**. Guárdalo como un secreto: quien lo tenga
   controla tu bot. **Nunca lo pegues en chats, capturas ni en el código.**
3. Crea un **canal privado** para tu música y añade tu bot como
   **administrador** del canal.
4. Conecta el bot a MusicP3 de una de estas dos formas:
   - variable de entorno `TELEGRAM_BOT_TOKEN` en tu alojamiento (se conecta
     solo al arrancar), o
   - desde la app, en **Ajustes → Telegram**, pegando el token ahí.
5. Reenvía tus canciones al canal (archivos de 20 MB o menos) y pulsa
   **Sincronizar** en la app. Aparecerán con portada, álbum y letra.

## Variables de entorno

| Variable | Obligatoria | Qué es |
|---|---|---|
| `APP_PASSWORD` | Sí, si la expones a internet | Contraseña para entrar a tu instancia. Sin ella, cualquiera con la dirección puede usarla. |
| `TELEGRAM_BOT_TOKEN` | No | Token de tu bot; se conecta solo al arrancar. También puedes conectarlo desde la app. |
| `DATA_DIR` | No | Carpeta de datos (`./data` por defecto; `/data` en Docker). Debe ser persistente. |
| `PORT` | No | Puerto (`3000` por defecto; los alojamientos lo fijan). |
| `SESSION_SECRET` | No | Firma de sesiones y enlaces de audio/portada. Si falta, se genera una y se guarda en `DATA_DIR`. |

## Seguridad y privacidad

- **Autoalojado de verdad**: tu token, tu biblioteca y tus archivos viven en
  tu servidor. No hay servidor central de MusicP3.
- El token nunca se devuelve al navegador ni aparece en URLs; el audio se
  sirve desde tu servidor con enlaces firmados.
- La contraseña protege la API; la sesión dura 30 días en una cookie
  `HttpOnly`. Usa una contraseña larga y única.
- Haz copia de seguridad de `DATA_DIR` si te importa conservar favoritos,
  listas y estadísticas (la música en sí sigue en tu Telegram).
- MusicP3 reproduce **tu** música: la que tú subiste a tu canal o a la app.
  No descarga de plataformas ni ofrece catálogo alguno.

## Fuentes externas

- **Letras**: [LRCLIB](https://lrclib.net), base de datos abierta de letras
  sincronizadas. Si una canción no está, la app lo dice y sigue.
- **Portadas de álbum** (solo cuando el archivo no trae la suya) y **foto y
  ficha de artista**: catálogo público de iTunes / Apple Music. Es una pieza
  intercambiable (`server/src/actions.ts`): Apple podría cambiar su página o
  limitar el acceso, y en ese caso las fichas dejarían de actualizarse, pero
  tu biblioteca y tu música seguirían intactas. Respeta los términos de uso
  de cada servicio si adaptas el proyecto.

## Desarrollo

```bash
bun install
bun run dev          # compila el cliente y arranca el servidor con recarga
bun run typecheck    # TypeScript estricto, cliente y servidor
```

Estructura:

```
client/   React + Tailwind. App instalable (PWA) con modo sin conexión
          (IndexedDB): biblioteca guardada, descargas, portadas y letras.
server/   Bun. Acciones tipadas (actions.ts), SQLite con Drizzle
          (schema.ts, migrations/) y archivos en disco (blobs).
```

La app nació dentro de [Muse](https://muse.ai) como reproductor
personal y se portó a este proyecto autoalojado sustituyendo las piezas de la
plataforma (acciones, base de datos y blobs) por equivalentes propios en
`server/src/sdk.ts` y `server/src/index.ts`, sin tocar la lógica musical.

## Contribuir

¡Claro! Lee [CONTRIBUTING.md](CONTRIBUTING.md). Las mejoras que más se
agradecen: nuevas fuentes de letras/portadas, idiomas, y pulido de la
experiencia sin conexión.

## Licencia

[MIT](LICENSE) — úsalo, modifícalo y compártelo citando el proyecto.
