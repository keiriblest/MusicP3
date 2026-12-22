# Historial de cambios

MusicP3 Pages, versión solo-cliente para GitHub Pages. La versión actual es **1.30.0** (service worker v31).

Arreglo 10 (v1.10.0): la pestaña Letra ya no bloquea la app si LRCLIB no encuentra letra o falla; estado de error con Reintentar y pestañas/Volver siempre disponibles.

Arreglo 11 (v1.11.0): letras con fallback de búsqueda LRCLIB si el exacto falla por featuring/remix, álbum o duración; elige la mejor coincidencia prefiriendo sincronizada y no guarda «sin letra» si la búsqueda quedó incompleta.

Arreglo 12 (v1.12.0): letra sobre fondo negro puro, sin segundos junto a las líneas, relleno solo en la línea activa y scroll manual que manda: si te alejas leyendo, no te baja solo; vuelve a seguir con «Seguir letra», al tocar una línea o al entrar en Letra.

Arreglo 13 (v1.13.0): letra sin relleno progresivo ni palabra a palabra: la frase entera se destaca de golpe y salta de trozo en trozo según el tiempo, estilo Spotify, sobre fondo negro y sin segundos; solo se actualiza al cambiar de frase, así no ralentiza la página.

Arreglo 14 (v1.14.0): paquete «Compartir sin miedo»: onboarding en orden seguro
(instalar icono antes de pegar el token, aviso de navegador interno y relay
como paso explícito), compartir/copiar enlace sin token, Ajustes reordenado
con versión, almacenamiento y borrar solo descargas, «Solo probar» del relay
sin guardar, listas y cola editables de verdad, borrado de pista que limpia
cola/listas/sesión y accesibilidad mejorada.

Arreglo 15 (v1.15.0): paquete «Rápida y segura»: Biblioteca/búsqueda/scroll
mucho más ligeros (la cola de cada lista se guarda una vez en memoria, no
repetida en cada fila; buscar solo repinta resultados; portadas y fotos solo
se hidratan al entrar en pantalla), renders parciales al pausar/favorita/
menú/aleatorio/repetición/cambiar de canción, arranque que pinta antes de
reconciliar/sincronizar, enriquecimiento que respeta backoffs y no espera a
Cover Art Archive si Deezer ya acertó, importación validada sin relay/token
sin confirmación, offset de Telegram por bot con límite visible de 6.000
novedades por sincronización y reintento automático de portadas incrustadas
al guardar el relay.

Arreglo 16 (v1.16.0): paquete «Que nunca te deje tirado»: sesión restaurada
en pausa, shuffle con bolsa e historial, anti-carreras al cambiar de canción,
reintentos acotados de streaming, descargas que no se borran por un error
transitorio, timeouts de cuerpo, migración legible honesta, caché automática
con límite y prioridad manual, copia completa con fusión segura y portadas/
fotos que no se pierden por offline o sonda lenta.


Arreglo 17 (v1.17.0): paquete «Biblioteca sana y editable»: panel de salud en
Ajustes (sin álbum/pista/género/año/duración, duplicadas, sin letra, artistas
sin foto, descargas pendientes/rotas y almacenamiento), «Reparar todo» por
tandas con progreso y cancelación (etiquetas incrustadas vía relay, Deezer con
matching seguro para álbum/tracklist/número/género/año, portadas, fotos,
letras y descargas; nunca pisa manuales ni metadatos editados), edición manual
protegida por canción, número de pista en álbumes, filtro de artistas, ficha
de artista con reproducir/aleatorio/descargar/top/álbumes/minutos y
estadísticas ricas. En iOS iTunes no funciona dentro de la app porque
redirige a su app: mandan etiquetas y Deezer.

Arreglo 18 (v1.18.0): paquete «Artistas como en Muse, vía tu relay». El
relay v2 añade un endpoint de metadatos con lista blanca Apple/iTunes, sin
token, con validación de artista/id/URL, CORS, health con versión y
capacidades y límite básico anti-abuso. La app detecta relay v1/v2, guía la
actualización copiando el código y probando health, cruza tus canciones para
evitar homónimos y guarda género, biografía, fuente/enlace y foto oficial
Apple 1200 sin conexión; reintenta a los 14 días si falta foto/biografía,
Deezer queda de respaldo y la foto manual manda siempre.


Arreglo 19 (v1.19.0): paquete «Subir música desde el iPhone». Desde Inicio,
Biblioteca, Ajustes o la pantalla inicial puedes elegir uno o varios audios
de Archivos. MusicP3 valida tipo/tamaño, lee etiquetas, portada incrustada y
duración, avisa de posibles duplicadas y muestra una vista previa editable
antes de guardar. El audio queda en IndexedDB, marcado «Solo en este
dispositivo», suena sin conexión y se busca letra/artista sin pisar la
portada incrustada ni los metadatos editados. Salud y estadísticas distinguen
locales presentes y pendientes de reponer; la copia JSON no lleva el audio,
solo marca esas locales para reponerlas desde Archivos. «Borrar solo las
descargas» y la caché automática nunca tocan una local; borrarla desde su
menú sí limpia su blob. Opcionalmente, solo si se conoce el canal, hay bot y
el archivo pesa 20 MB o menos, puedes confirmar el envío con
`sendAudio`/`sendDocument`; la misma pista queda enlazada con Telegram sin
duplicarse. Si no es viable o el envío falla, queda claramente local y no se
promete sincronización.

Arreglo 20 (v1.20.0): paquete «Acabado Muse». Favoritas, listas
inteligentes y listas propias usan mosaicos de hasta cuatro portadas
distintas, hidratadas solo al entrar en pantalla. Inicio muestra Favoritas y
listas inteligentes en carrusel y el Mix del día con canciones visibles y
botón para descargarlo. Álbumes y Listas tienen buscador por álbum/lista,
artista y canción. Biblioteca se puede ordenar por título, artista,
añadidas hace poco o más escuchadas, y el orden se guarda y viaja en la
copia. La descarga en bloque (biblioteca, álbum, artista, lista o Mix)
muestra una barra global con progreso, cancelar y reanudar conservando los
trozos; el resumen no promete portada/letra para todas: son extras que se
completan aparte si están disponibles y Salud muestra si falta alguna. El
temporizador añade «Al terminar esta canción» y minutos personalizados
(1–720). Al volver a primer plano, si hay token y conexión y pasaron más de
5 minutos desde la última sincronización, MusicP3 sincroniza una sola vez
sin duplicar si ya había una en curso.


Arreglo 21 (v1.21.0): paquete «Descubrir y conseguir canciones». Nueva
pestaña Descubrir con búsqueda de canciones/álbumes en Deezer y Apple Music
vía relay v4, portada/artista/álbum/duración, preview oficial de 30 s sin
guardarla, abrir en plataforma, marca «Ya está en tu biblioteca» y
Pendientes/deseadas persistentes. Pegar enlaces de Spotify, YouTube o Apple
Music crea pendientes con metadatos seguros oEmbed/relay y lista blanca.
«Novedades de mis artistas» aparece en Inicio, Descubrir y Ajustes, se
comprueba al abrir (máximo cada 6 horas) y manualmente, deduplica avisos y
permite preview, abrir y añadir a Pendientes. Pendientes tiene vista propia
para quitar, subir/buscar tu archivo, sincronizar el canal y enviar a
Telegram solo cuando ya existe el archivo local y con confirmación. Al
sincronizar o subir una coincidencia por título/artista/duración, la
pendiente se retira y se avisa. Pendientes, novedades vistas/caché y última
comprobación viajan en la copia. Legalidad: no se descargan canciones
completas de plataformas ni se integra ningún bot de terceros; el token no
va a metadatos. Si configuras tu propio bot inline y tu canal, solo se copia
la consulta para que la pegues tú en ese canal. Requiere actualizar el Worker a relay v4 para Apple/enlaces/
novedades completas; Deezer sigue funcionando sin relay.

Arreglo 22 (v1.22.0): rediseño A de cinco pestañas — Inicio, Biblioteca
(Canciones/Álbumes/Artistas con chips), Descubrir (Buscar/Pendientes/
Novedades con contadores), Listas con «Nueva lista» arriba y Más (estadísticas,
salud, descargas, ajustes por categorías, compartir, ayuda y acerca de).
Búsqueda global y botón «+ Añadir»; en PC, barra lateral con subdestinos.
Las rutas antiguas (#/albums, #/artists, #/settings…) siguen funcionando.
Tras subirlo y recargar una vez, en Más → Acerca de debe decir versión 1.22.0
y service worker v23.
Arreglo 23 (v1.23.0): corrección de navegación — los subenlaces de la barra
lateral de PC ya no se cuelan en la barra inferior móvil (causa de las letras
montadas); cinco pestañas en rejilla fija con etiquetas legibles desde 320 px,
mini-reproductor y descarga sin tapar la barra, y sidebar de PC alineada con
marca propia. Tras subirlo y recargar, Más → Acerca de debe decir versión
1.23.0 y service worker v24.
Arreglo 24 (v1.24.0): letras multilingües separadas por variante —original/
nativa por defecto y traducción o romanización solo si se elige, con la
elección guardada por canción—; tarjeta de letra compacta en el reproductor
que se amplía a una vista completa con scroll contenido, línea actual
anclada y botón «Volver a la línea actual»; barra de tiempo grande con
arrastre suave, preview de tiempo/restante y buffered; temporizador dentro
del menú de tres puntitos con indicador discreto si está activo. Tras subirlo
y recargar, Más → Acerca de debe decir versión 1.24.0 y service worker v25.
Arreglo 25 (v1.25.0): reproductor sin pestañas Portada/Letra/Cola ni botón
de texto para ampliar. La vista normal muestra portada arriba y debajo un
recuadro de letra que baja suavemente siguiendo la frase, con selector de
idioma discreto e icono de expandir en la esquina; ese icono abre solo la
letra a pantalla completa con controles esenciales y vuelve a portada +
recuadro. El botón de tres rayitas junto a los controles sustituye
portada/letra por la cola gestionable y al tocarlo otra vez vuelve. Atrás y
Escape salen primero de letra completa/cola. Retoque visual minimalista con
presencia: fondo negro, superficies suaves, menos bordes/ruido, jerarquía
tipográfica mayor y acento configurable, conservando pegatina/vinilo.
Novedades de artistas corregidas: la llamada de álbumes de Deezer ahora pide
JSONP (`output=jsonp`, causa de fallos/esperas), incluye artistas solo en
colaboración, reutiliza el ID de Deezer guardado, acepta álbumes sin campo
artist, distingue éxito/vacío/error/parcial, no marca un error como
comprobación buena y ofrece Reintentar con aviso claro si falta relay o es
anterior a v3. Tras subirlo y recargar, Más → Acerca de debe decir versión
1.25.0 y service worker v26.

Arreglo 26 (v1.26.0): controles de reproducción centrados de verdad con
rejilla simétrica (play en el centro exacto, anterior/siguiente a igual
distancia y cola sin desplazar), portada totalmente centrada sin disco
detrás y sin etiquetas decorativas ni estado del bot en Inicio. Inicio
solo muestra novedades ya disponibles en carrusel horizontal con botón +
para Pendientes; comprobando/vacío/error no aparecen ahí y quedan en
Descubrir → Novedades con Reintentar. Apple Music se consulta en serie,
con pausas, reintentos con backoff ante 403/429/502, cortacircuitos,
caché antes que el límite de ritmo y guardado del ID de artista para no
repetir búsquedas; el relay se actualiza a v4 (v3 sigue funcionando).
Tras subirlo y recargar, Más → Acerca de debe decir versión 1.26.0 y
service worker v27.

Arreglo 27 (v1.27.0): Inicio y Biblioteca con tipografía más grande y
legible en títulos, filas, portadas, buscador, subpestañas y filtros.
Controles de reproducción emparejados y simétricos —favorita/cola,
aleatorio/repetición y anterior/siguiente rodean el play en el centro
exacto, sin columna vacía entre aleatorio y anterior— con tamaños por
jerarquía y estados activos claros. Mix del día compacto en Inicio:
título y botón Reproducir juntos, solo cuatro portadas de muestra en
carrusel horizontal (tres y el pico de la cuarta en móvil, cuatro en PC)
y Descargar/Aleatorio total como acciones discretas. Pendientes baja en
Inicio hasta justo antes de Más escuchadas como resumen sereno; las
novedades disponibles siguen en carrusel con botón + y sin errores en
Inicio. Tras subirlo y recargar, Más → Acerca de debe decir versión
1.27.0 y service worker v28.

Arreglo 28 (v1.28.0): el botón manual de actualizar/sincronizar primero
busca una versión nueva de la app; si el service worker nuevo está listo,
guarda la sesión/posición, avisa si algo suena y recarga una vez para
aplicarla. Si no hay versión nueva, sincroniza las canciones nuevas del
canal como siempre. Las sincronizaciones automáticas no recargan. El icono
de descargada pasa a un check limpio dentro de un círculo de acento, con
arco girando mientras descarga y flecha en círculo cuando aún no está. En
Listas, el buscador queda separado de las tarjetas con más aire en móvil y
PC. Nuevo icono de app original: nota musical minimalista sobre negro con
degradado cálido, dividida por tres rayas curvas decrecientes; incluye
192/512, maskable 512, Apple Touch 180 y favicon 32. Tras subirlo y
recargar una vez, Más → Acerca de debe decir versión 1.28.0 y service
worker v29; desde entonces el botón podrá aplicar las siguientes.


Arreglo 29 (v1.29.0): en Ajustes → Conexión puedes escribir el @usuario
del bot inline que quieras usar en Pendientes. Se valida y se guarda solo
en tu dispositivo, viajando saneado en la copia sin token. Cada pendiente
tiene «Preguntar a Telegram»: copia `@bot artista - canción`, abre ese bot
y te recuerda pegarla en tu canal o en Mensajes guardados, elegir el
resultado y reenviarlo a tu canal para que al sincronizar salga sola de
Pendientes. Si no hay bot configurado, te lleva directo al campo. MusicP3
no recomienda ningún bot ni automatiza descargas. El temporizador de los
tres puntitos ahora es una fila más del menú, expandible, con el mismo
diseño e iconos que el resto y estado activo claro. Tras subirlo, Más →
Acerca de debe decir versión 1.29.0 y service worker v30.

Arreglo 30 (v1.30.0): «Preguntar a Telegram» ya no abre el bot inline.
En Ajustes → Conexión guardas también el enlace o @usuario de tu canal
(vale @tu_canal, https://t.me/tu_canal o el enlace de invitación de un
canal privado); se valida, se guarda en tu dispositivo y viaja saneado en
la copia sin token. En Pendientes, el botón copia `@bot artista - canción`
y abre tu canal para que pegues la consulta, elijas el resultado y
sincronices. Telegram no permite que una web ni un bot dispare la consulta
inline de otro bot. Si falta bot o canal, te lleva a Ajustes y enfoca el
campo que falta. Tras subirlo, Más → Acerca de debe decir versión 1.30.0 y
service worker v31.
