# Seguridad y privacidad — MusicP3 Pages

## Modelo

MusicP3 Pages es **solo-cliente**: no hay servidor propio, cuentas ni base de
datos remota. La página estática se sirve desde GitHub Pages y todo lo demás
ocurre en el dispositivo de cada persona.

- El **token del bot** se guarda únicamente en IndexedDB del navegador de ese
  dispositivo. Nunca va en el código, en la URL de la página, en logs ni en
  ningún servidor de MusicP3 (no existe).
- El navegador habla **directamente** con `api.telegram.org` (la Bot API
  responde con `Access-Control-Allow-Origin: *`, verificado), con
  `itunes.apple.com` (portadas/álbumes/artistas) y con `lrclib.net` (letras).
  No hay intermediarios.
- La **copia de seguridad** exportada no incluye el token salvo petición
  explícita con advertencia. Si la incluyes, trátala como una contraseña:
  quien tenga ese archivo controla tu bot.
- El service worker solo cachea los archivos de la app. Nunca cachea
  peticiones a Telegram, así que el token no pasa por la caché.
- La página lleva una Content-Security-Policy restrictiva y no carga scripts
  externos. Todo el contenido de la biblioteca se escapa antes de pintarlo.

## Riesgos que debes conocer

- **Pega tu token solo en la página oficial** de MusicP3. Una copia maliciosa
  de la página podría robarlo: el código es abierto para que puedas comprobar
  qué hace, pero una página distinta es otra página.
- Quien tenga tu dispositivo desbloqueado podría extraer el token del
  almacenamiento del navegador. Es el precio de no tener servidor: a cambio,
  nadie más custodia tu token.
- **Un bot por dispositivo**: la cola de actualizaciones de un bot se consume
  una sola vez. Dos aparatos (u otro servidor) sincronizando con el mismo bot
  se roban las canciones nuevas y Telegram devuelve error 409 si coinciden.
- La sincronización **consume** las actualizaciones del bot (`getUpdates` con
  offset persistente) y solo procesa mensajes de canal (`channel_post`). Si
  usas ese bot para otra cosa, no compartas bot con MusicP3: crea uno dedicado.
- Si crees que tu token se ha filtrado, revócalo en @BotFather
  (`/mybots` → tu bot → API Token → Revoke) y pega el nuevo en la app.

## Borrar tus datos

Ajustes → «Borrar todo de este dispositivo» elimina token, biblioteca,
descargas, letras y ajustes de ese navegador. Tu canal de Telegram no se toca.
Desconectar el bot conserva la biblioteca local y las descargas.
