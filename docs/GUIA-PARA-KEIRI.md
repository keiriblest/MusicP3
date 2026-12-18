# Guía para Keiri: publicar MusicP3 Pages

Tu app de Muse no se ha tocado. Esto es solo la versión nueva para GitHub.

## Subirla a tu repo (tú, cuando digas)

Opción A — desde el navegador de GitHub:
1. Entra en tu repo `keiriblest/musicp3`.
2. **Add file → Upload files** y sube el contenido del zip descomprimido
   (incluida la carpeta `.github`). Si el navegador no deja subir carpetas
   ocultas, crea el archivo `.github/workflows/pages.yml` a mano con
   **Add file → Create new file** y pega su contenido.
3. Commit en `main`.

Opción B — con git en tu PC:
```sh
git clone https://github.com/keiriblest/musicp3.git
# copia dentro el contenido del zip (sustituye lo anterior si quieres que
# el repo sea solo la versión Pages)
git add -A && git commit -m "MusicP3 solo-cliente para GitHub Pages" && git push
```

Ojo: si sustituyes el contenido, la versión con servidor (Docker/Oracle) deja
de estar en el repo. Si quieres conservar ambas, sube esta versión a una
carpeta `pages/`… pero entonces la URL sería `…/musicp3/pages/` y el workflow
habría que ajustarlo. Lo simple: el repo pasa a ser la versión Pages, que es
la que has elegido. La versión servidor sigue en el historial de git.

## Activar GitHub Pages

1. Repo → **Settings → Pages**.
2. En **Build and deployment → Source**, elige **GitHub Actions**.
3. Pestaña **Actions**: el workflow «Publicar MusicP3 en GitHub Pages» se
   ejecuta solo al subir a `main`. Cuando termine en verde, tu app estará en
   **https://keiriblest.github.io/musicp3/**

## Primera vez en tu iPhone

1. Abre https://keiriblest.github.io/musicp3/ en Safari.
2. Pega el token de tu bot. **Importante**: si la versión de Muse sigue
   sincronizando con el mismo bot (@MusicP320bot), se robarán las canciones
   nuevas entre sí. Lo limpio: crea un bot nuevo para Pages (p. ej.
   «MusicP3 Pages Bot»), hazlo administrador de tu canal y reenvía tu música
   una vez. Así Muse y Pages conviven sin pisarse.
3. Espera a que sincronice (con cientos de canciones tarda un rato; deja la
   app abierta). Portadas y artistas se completan solos por tandas.
4. Safari → Compartir → **Añadir a pantalla de inicio**: icono pequeño, abre a
   pantalla completa.
5. Prueba: descarga un álbum con wifi, modo avión, ábrelo y mira la letra.

## Compartirla

Pasa el enlace a quien quieras: cada persona pega **su** token, usa **su**
canal y sus datos quedan en **su** teléfono. Tú no custodias nada de nadie.
