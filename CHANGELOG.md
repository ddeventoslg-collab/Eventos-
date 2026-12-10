# Changelog

## [0.3.1] — Registro e inicio de sesión

- Registro por correo con bcrypt y consentimientos, inicio/cierre y consulta de sesión en MariaDB.
- Cookie de sesión HttpOnly, control de origen, limitación de intentos y protección visual básica de rutas administrativas.
- Pruebas de integración en MariaDB aislada y recorrido real en Chrome. Verificación de correo, recuperación, permisos y sesiones avanzadas permanecen pendientes.

## [0.3.0] — Fase 3 en curso

- Preparados modelos y migración aditiva para tokens de un solo uso, consentimiento, invitaciones y auditoría; aplicada en desarrollo y en la base de pruebas independiente tras copia de seguridad.
- Añadidas primitivas de bcrypt/JWT, validaciones y política inicial de autorización con pruebas unitarias. Aún no están integradas en endpoints ni interfaz.
- Playwright admite un puerto local alternativo mediante `PLAYWRIGHT_PORT`.

## [0.2.0] - 2026-12-08

- Identidad vectorial, estilos, modo claro/oscuro, componentes reutilizables, interfaz pública y estructura administrativa adaptable.
- Navegación y búsqueda funcionales, menús y pantallas de módulos futuros identificadas como pendientes.
- Pruebas Playwright de rutas, consola, teclado, temas y tamaños de pantalla; conexión real de API y MariaDB verificada.

## [0.1.0] - 2026-12-08

### Added

- Monorepo npm para web, API y paquetes compartidos.
- API de estado protegida por configuración HTTP inicial y prueba de integración.
- Cliente React inicial que verifica la comunicación real con la API.
- Esquema Prisma inicial multi-organización con bases para identidad OAuth y remitentes autorizados.
- Migración inicial de MariaDB y una base sombra local aislada para Prisma.
- Reglas de desarrollo, arquitectura, roadmap, progreso, guía de entorno/OAuth y configuración de calidad.

### Verified

- Conexión real API–Prisma–MariaDB y proxy Vite–API.
- Formato, lint, tipos, 2 pruebas de integración y build de producción.
- Auditoría final: comprobación de archivos preparados para Git y exclusión del `.env` local, repetición de pruebas y verificación de la migración y conexión reales.

### Pending

- Autorización para iniciar la Fase 2.
