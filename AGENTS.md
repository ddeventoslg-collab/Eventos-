# Reglas permanentes de EventFlow QR

## Alcance y tecnologías

- La plataforma es un SaaS multi-organización para eventos; toda consulta de datos privados debe quedar limitada por `organizationId` en backend y repositorios.
- Frontend: React, TypeScript, Vite y Tailwind CSS. Backend: Node.js, Express, TypeScript y Prisma con MariaDB Community 11.4 LTS (127.0.0.1:3307, conector mysql). No usar PostgreSQL.
- Usar npm workspaces. No agregar dependencias sin justificación, compatibilidad verificada y uso real.
- La zona horaria predeterminada es `America/Bogota`; persistir fechas en UTC y convertirlas en la presentación.

## Seguridad

- Nunca confirmar secretos, tokens, credenciales, datos personales, certificados ni archivos de almacenamiento.
- No usar `root` de MariaDB como usuario permanente de la aplicación. Las credenciales locales viven solo en archivos `.env` ignorados.
- Aplicar validación de entrada en cliente y servidor, autorización por rol, aislamiento multi-tenant, rate limiting, Helmet, CORS restringido y errores sin detalles sensibles.
- Las contraseñas se almacenarán con bcrypt; los tokens de sesión se revocarán y los tokens OAuth/SMTP se cifrarán en el backend. No registrar tokens.
- Los únicos métodos de autenticación son correo y contraseña y Google OIDC con state, nonce y PKCE. La futura autorización de envío es independiente: Google usará `gmail.send` y Microsoft, si se implementa para correo, `offline_access` y `Mail.Send`. Nunca pedir acceso a lectura de buzones.
- Los envíos automáticos solo usarán una cuenta autorizada de la misma organización; si se revoca, la cola se pausa.

## Calidad y forma de trabajo

- TypeScript estricto, componentes y módulos pequeños, nombres descriptivos y lógica de negocio fuera de componentes visuales.
- Ejecutar `npm run lint`, `npm run typecheck`, `npm run test` y `npm run build` antes de declarar una fase verificada. Registrar resultados reales en `PROGRESS.md`.
- Las migraciones son versionadas y se ejecutan solo contra el entorno configurado. No eliminar ni resetear bases de datos sin autorización explícita.
- No enviar correos reales, publicar, ni avanzar de fase sin autorización explícita del usuario.
- Antes de cada fase, leer `AGENTS.md`, `ROADMAP.md` y `PROGRESS.md`; al finalizar, actualizar documentación y preparar un punto de control Git sin publicar.
