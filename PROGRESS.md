# Progreso

## Estado actual

Fases 1 y 2 implementadas y verificadas el 8 de diciembre de 2026. La Fase 3 requiere autorización.

## Fase 2

- Identidad vectorial propia, favicon, paleta, tipografía de sistema, iconos Lucide y estilos compartidos con modo claro/oscuro persistente.
- Portada pública, acceso/registro/recuperación visuales, dashboard, páginas de módulos, perfil y 404. Las funciones futuras se identifican como pendientes; no se muestran cifras ficticias.
- Barra lateral adaptable y plegable, migas, búsqueda con `Ctrl+K`/`⌘+K`, menús de perfil, organización y notificaciones, enlaces y accesos rápidos.
- Componentes compartidos de tarjeta, estado vacío, botones, campos, selectores, alertas, tabla, paginación, progreso, esqueleto y diálogo. Los controles de negocio, filtros específicos y confirmaciones se integrarán con cada módulo futuro.
- Playwright: 6/6 pruebas aprobadas; 28 rutas, errores de consola, teclado/búsqueda, persistencia del tema, menú móvil, 375/768/1440 px y capturas en claro/oscuro. Se revisaron visualmente capturas de escritorio y móvil. Estas pruebas no constituyen una auditoría exhaustiva de accesibilidad ni de lectores de pantalla.
- `lint`, `typecheck`, `format:check`, `build` y 2/2 pruebas Vitest aprobados; API y proxy devolvieron `ok` con MariaDB real. No se hicieron envíos ni conexiones OAuth.

## Implementado

- Estructura de monorepo npm con `apps/api`, `apps/web`, `packages/shared` y almacenamiento local ignorado.
- API Express tipada con `GET /api/health`, Helmet, CORS restrictivo, límite de solicitudes, límite de cuerpo JSON, manejo de errores y cabecera de tecnología desactivada.
- Web React/Vite/Tailwind que muestra el resultado real del endpoint de estado.
- Esquema Prisma inicial para usuarios, identidades locales/OAuth, organizaciones, membresías, sesiones, cuentas de correo conectadas y eventos.
- Configuración de ESLint, Prettier, TypeScript, Vitest/Supertest y ejemplos de variables de entorno.
- Documentación de arquitectura, OAuth y correo futuro.
- Base `eventflow_qr`, usuario MariaDB dedicado limitado a sus bases y base sombra `eventflow_qr_shadow` para migraciones de desarrollo. Las credenciales y secretos aleatorios viven solo en `apps/api/.env`, ignorado por Git.
- Migración Prisma inicial versionada: `20261208193710_init`.

## Verificado

- Directorio de proyecto inicialmente vacío.
- Node.js `v26.14.0`, npm `11.21.3`, Git `2.56.1.windows.2`.
- XAMPP incluye MariaDB `10.4.24`; se inició para la comprobación.
- MariaDB responde en `127.0.0.1:3306`; las bases de desarrollo usan `utf8mb4` y `utf8mb4_unicode_ci`.
- `prisma migrate status` confirmó que la base está actualizada con una migración aplicada.
- `GET http://localhost:3000/api/health` respondió `ok` para API y base de datos.
- `http://localhost:5173/` respondió y su proxy `/api/health` devolvió `ok` para API y MariaDB.
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test` (2/2) y `npm run build` terminaron correctamente.
- Auditoría final del 8 de diciembre de 2026: se repitieron correctamente formato, lint, tipos, compilación y 2 pruebas; Prisma confirmó una migración aplicada y la API y el proxy Vite respondieron `ok` con MariaDB activa.
- Revisión del índice Git: `.env` real y almacenamiento están excluidos; los `.env.example` contienen marcadores. Una búsqueda por patrones comunes de claves no detectó secretos en los archivos preparados; esta comprobación no garantiza la ausencia de todos los datos sensibles.

## Pendiente / bloqueo

- Esperar autorización antes de iniciar la Fase 3.
- Antes de un despliegue o uso fuera de desarrollo: reemplazar los secretos locales si se exponen, crear los clientes OAuth reales, registrar URI de redirección definitivas y completar la verificación de proveedores necesaria.
- La identidad de autor de Git se configuró y verificó localmente; la Fase 1 quedó en el commit `d527986`.
- La autenticación, el control de acceso multi-organización, la validación de remitentes y el cifrado de tokens todavía no están implementados; el esquema inicial por sí solo no impide vincular un evento con una cuenta de correo de otra organización. Deben implementarse y probarse en las fases correspondientes antes de usar datos reales.
- Las dos pruebas automatizadas de salud simulan la consulta de base de datos; la conectividad real se verificó por separado. La API escucha en todas las interfaces de red por defecto, por lo que debe restringirse o protegerse antes de exponerla fuera del entorno local.

No hay errores críticos identificados. Vitest y Vite requieren ejecutar su proceso auxiliar `esbuild` fuera del sandbox de esta sesión; fuera de ese aislamiento, ambas verificaciones finalizaron correctamente.
