# MusicP3 Pages — tu música de Telegram, sin servidor

MusicP3 es un reproductor personal: tu biblioteca vive en **tu canal privado de
Telegram**, servida por **tu propio bot**, y suena en tu iPhone, Android o PC
como una app con icono pequeño.

Esta es la versión **solo-cliente** para GitHub Pages:

- Cualquiera abre la página, pega el token de **su** bot y carga **su** música.
- El token y todos los datos (biblioteca, favoritas, listas, letras, descargas,
  ajustes) quedan **solo en ese dispositivo** (IndexedDB del navegador).
- **No hay servidor propio**: el navegador habla directamente con Telegram,
  iTunes Search y LRCLIB. Nadie custodia tokens ni música de nadie.
- Gratis de verdad: GitHub Pages sirve los archivos estáticos con HTTPS.

## Cómo usarla

1. En Telegram, habla con **@BotFather**, envía `/newbot` y guarda el token.
2. Crea un **canal privado** y añade tu bot como **administrador**.
3. Sube o **reenvía tu música al canal**. El bot solo ve mensajes que lleguen
   después de ser administrador: la música anterior hay que reenviarla una vez.
4. Cada archivo debe pesar **20 MB o menos** (límite de la Bot API pública).
5. Abre la página, pega tu token y sincroniza.
6. En el iPhone: Safari → Compartir → **Añadir a pantalla de inicio** para tener
   el icono pequeño que abre la app a pantalla completa. En Android/Chrome:
   «Instalar aplicación».

### Varios dispositivos

Usa **un bot por dispositivo**, todos administradores del mismo canal. Si dos
aparatos sincronizan con el mismo bot, se roban las canciones nuevas entre sí
(la cola de actualizaciones del bot se consume una sola vez). Lo mismo pasa si
otro servidor (por ejemplo otra copia de MusicP3) sincroniza con ese bot.

## Qué incluye

- Inicio con «Seguir escuchando», Mix del día, añadidas hace poco, álbumes y
  más escuchadas. Biblioteca, álbumes en orden de pista, artistas **incluidos
  los de featuring** con ficha propia, buscador insensible a acentos.
- Favoritas, listas propias y listas inteligentes (Mix del día, Más escuchadas,
  Sin escuchar, Añadidas hace poco, Colaboraciones). Estadísticas de biblioteca.
- Reproductor con vinilo girando, cola editable, «reproducir siguiente»,
  aleatorio, repetición, temporizador de apagado y controles de pantalla de
  bloqueo (Media Session).
- **Portadas**: la incrustada en el archivo manda; solo si no trae se busca en
  iTunes. La miniatura de Telegram es provisional.
- **Artistas**: identidad y género desde iTunes/Apple Music cruzando con tu
  biblioteca para evitar homónimos; foto oficial de Apple Music cuando el
  navegador puede leerla (hoy la página pública de Apple no permite lectura
  desde otra web, así que puede quedar la portada de álbum). La foto que subas
  a mano **manda siempre**. Nada de Wikipedia.
- **Letras** sincronizadas de LRCLIB, guardadas en el dispositivo al descargar.
- **Sin conexión**: descarga canciones, álbumes, listas o toda la biblioteca
  con portada y letra; la app abre y suena en modo avión con lo descargado.
- Fondo negro con color de detalles configurable en Ajustes.
- **Copia de seguridad** exportable/importable (biblioteca, favoritas, listas y
  ajustes). El token **no** va incluido salvo que lo pidas expresamente.
- Desconectar el bot o borrar todos los datos locales desde Ajustes.

## Publicar tu propia copia en GitHub Pages

1. Sube estos archivos a tu repositorio (rama `main`).
2. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. El workflow incluido (`.github/workflows/pages.yml`) publica la app en
   `https://TU_USUARIO.github.io/TU_REPO/` en cada push. Sin credenciales ni
   secretos: usa el token automático de Actions.
4. La app usa rutas relativas: funciona igual en `/musicp3/`, en la raíz de un
   dominio propio o en local (`npm run serve`).

## Límites honestos

- Solo sincroniza y enriquece **con la app abierta** (no hay servidor que
  trabaje en segundo plano). La primera sincronización de cientos de canciones
  tarda un rato con la app abierta; luego es incremental.
- Si borras la app o el navegador limpia sus datos, la biblioteca local se
  pierde: exporta una copia de vez en cuando. La música sigue en tu canal;
  reenviándola vuelve a entrar.
- Las descargas ocupan espacio en tu dispositivo y no viajan en la copia de
  seguridad (se vuelven a bajar de Telegram).
- La foto/biografía oficial de Apple Music depende de una página pública que
  hoy bloquea la lectura desde el navegador; el proveedor está aislado en el
  código para cambiarlo si Apple abre una vía.

## Desarrollo

Sin dependencias ni build: HTML, CSS y JavaScript vanilla.

```sh
npm test        # tests de lógica + sintaxis
npm run serve   # http://localhost:8080
```

Licencia MIT. MusicP3 no está afiliado a Telegram ni a Apple.
