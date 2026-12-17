# Contribuir a MusicP3

Gracias por querer mejorar MusicP3. Es un proyecto personal que se abrió para
que cada quien lo autoaloje y lo haga suyo; las contribuciones pequeñas y
claras son las que mejor entran.

## Antes de empezar

- Busca si ya hay un *issue* sobre lo mismo; si no, ábrelo contando qué
  quieres cambiar y por qué. Para cambios grandes, mejor acordarlo ahí antes
  de escribir código.
- MusicP3 es **autoalojado y de un solo usuario por instancia** por diseño:
  nada de cuentas, registro público ni custodiar tokens o música de terceros.
  Las propuestas en esa dirección se cerrarán con cariño.
- La app reproduce la música que cada usuario subió a su propio Telegram.
  No se aceptan funciones para descargar de plataformas de streaming.

## Desarrollo local

Requiere [Bun](https://bun.sh) ≥ 1.2.

```bash
bun install
bun run dev        # compila el cliente y arranca el servidor (puerto 3000)
bun run typecheck  # debe pasar sin errores antes de abrir el PR
```

Sin `APP_PASSWORD` la instancia local queda abierta, que es lo cómodo para
desarrollar. Para probar la sincronización necesitas tu propio bot de
Telegram (en el README está la guía); nunca uses el token de otra persona ni
lo subas al repositorio.

## Estilo

- TypeScript estricto en cliente y servidor; sin `any` nuevos si se puede
  evitar.
- Comentarios y textos de la interfaz en español, como el resto del proyecto,
  explicando el *porqué* cuando no es obvio.
- La interfaz es primero para teléfono (iPhone): nada de scroll horizontal,
  controles alcanzables con el pulgar y estados sin conexión cuidados.
- Sin dependencias nuevas salvo que aporten mucho: el proyecto se mantiene
  ligero a propósito (React, TanStack Query, Drizzle, Zod y poco más).

## Pull requests

1. Una cosa por PR, con descripción de qué cambia y cómo lo probaste.
2. `bun run typecheck` y `bun run build` en verde.
3. Si tocas el esquema de la base de datos, añade una migración nueva en
   `server/migrations/` y aplícala en `server/src/index.ts`; nunca edites
   una migración ya publicada.
4. Si tocas fuentes externas (letras, portadas, artistas), deja la pieza
   intercambiable y documenta qué pasa si esa fuente falla: la biblioteca
   del usuario nunca debe romperse por un servicio externo.

## Seguridad

Si encuentras un fallo de seguridad, no lo publiques en un issue: sigue
[SECURITY.md](SECURITY.md).
