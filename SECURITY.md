# Seguridad

MusicP3 es autoalojado: cada instancia guarda el token de Telegram y la
biblioteca de su dueño en su propio servidor. Aun así, un fallo aquí puede
exponer datos de quien lo despliega, así que se trata en serio.

## Reportar un fallo

No abras un issue público con detalles explotables. Usa el reporte privado
de vulnerabilidades de GitHub (*Security → Report a vulnerability*) en este
repositorio, contando qué pasa, cómo reproducirlo y qué impacto tiene.

## Buenas prácticas para quien despliega

- Define siempre `APP_PASSWORD` con una contraseña larga y única antes de
  exponer la instancia a internet.
- Sirve MusicP3 solo por HTTPS (los alojamientos del README lo hacen solos).
- Guarda el token de tu bot como secreto del alojamiento o conéctalo desde
  la app; nunca lo pongas en el código, en capturas ni en chats. Si se
  filtra, revócalo en BotFather (`/revoke`) y conecta el nuevo.
- Mantén copia de seguridad de `DATA_DIR` y actualiza la imagen cuando haya
  versiones nuevas.
