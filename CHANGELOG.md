# Changelog

## Fase 11 — Estadísticas y reportes

- Cierre funcional de la Fase 10 tras abrir los adjuntos, revocar Gmail, volver a vincular y reintentar el trabajo pausado. Se mantiene el envío restringido.
- Panel con indicadores de MariaDB, evolución diaria, distribución de estados, comparación, asistencia corregida, cumplimiento de certificación, formularios por versión y comunicaciones.
- Seis reportes en XLSX, CSV y PDF con autorización por módulo y auditoría de exportaciones. Sin migraciones ni cambios de autenticación.

## Fase 10 — Comunicaciones en local

- Fase 9 completada funcionalmente tras las pruebas manuales del usuario. Se conservan los pendientes de impresión, fuentes y escala.
- Cuentas por organización, bandeja local, conexión Gmail independiente y SMTP, plantillas, automatizaciones, programación, reenvíos y seguimiento de lotes.
- Cola MariaDB, adjuntos QR y certificados, consentimiento promocional, baja, permisos y auditoría. Proveedores externos pendientes de verificación.

## Fase 9 — Certificados personalizados

- Cierre funcional de asistencia tras confirmación manual de entrada, salida y porcentajes.
- Editor con capas, diseños versionados e imágenes procesadas en servidor.
- Emisión individual y por lote, descarga PDF y ZIP, criterios configurables, excepciones auditadas e historial.
- Verificación local mediante código independiente, comparación del documento, revocación y reexpedición.

## Fase 8 — Asistencia local

- Fase 7 completada funcionalmente tras la confirmación manual de generación y escaneo. Quedan verificaciones físicas.
- Se incorporaron planes de asistencia, registro manual y por QR, horarios, avisos de duplicado, historial de correcciones, filtros, indicadores, elegibilidad y CSV.
- Se detallaron los requisitos de envío en el plan de la Fase 10. Sin emisión de certificados ni envíos.

## Fase 7 — Códigos QR

- Cierre de la Fase 6 tras la confirmación manual de formularios e inscripciones.
- Emisión automática, generación de faltantes, consulta, PNG, ZIP, revocación y regeneración.
- Escáner con cámara seleccionable, imágenes, entrada manual y sonidos opcionales. La comprobación de validez se registra en la auditoría sin crear asistencias.

## Fase 6 — Inscripciones y participantes

- Fase 5 completada tras confirmar la creación manual de formularios.
- Portal sin cuenta, consentimiento, control de cupos y duplicados por evento. Se conserva la versión publicada que recibió cada respuesta.
- Administración de participantes, búsqueda, filtros, orden, estados, altas manuales, auditoría y exportación CSV de la selección.

## Fase 5 — Formularios personalizados

- Cierre de la Fase 4 tras la confirmación manual del usuario.
- Constructor, vista previa y personalización por evento. Borradores y publicaciones numeradas con historial, permisos, aislamiento y auditoría en MariaDB.

## Fase 4 — Eventos en local

- Gestión de eventos por organización con modalidad, ubicación, capacidad, fechas y auditoría. Panel adaptable, filtros y agenda de próximos eventos publicados.
- La subfase 3.7 permanece abierta. Se conservan las versiones de Prisma y la autenticación actuales.

## [0.3.7 en curso] — Auditoría parcial

- Cambio autorizado a MariaDB 11.4.14 en 3307, con cuentas separadas para aplicación, pruebas y migraciones. Se conserva XAMPP.

- Retiradas las dos concesiones de PUBLIC sobre test y el patrón de bases con prefijo test_ en 3307. Se conservaron las ocho bases y los permisos directos.
- Servicio MariaDBEventFlow114 configurado en 127.0.0.1:3307 con respaldo de configuración y reinicio controlado. Se cotejaron 5111 filas antes de las pruebas. El ensayo precedió al cambio definitivo.

- Restauración controlada de una copia de pruebas, revisión de privilegios y dependencias, y controles de restauración de organizaciones y permisos en proceso de verificación.
- Tras las copias, la reparación piloto QUICK de `mysql.time_zone` y su comprobación dieron OK. Persisten 14 tablas pendientes de revisión según el último inventario. Se preparó el plan de migración independiente a MariaDB 11.4. La copia lógica de `mysql` quedó incompleta y se excluye.

- OAuth: se distinguen internamente las condiciones de rechazo de persistencia y se aclara cómo vincular un proveedor a una cuenta con contraseña; no se vincula automáticamente por correo.
- OAuth: se informa por separado del rechazo de credenciales del cliente y se añaden diagnósticos de etapa sin registrar datos sensibles. La configuración corregida dejó de recibir `invalid_client` antes de la prueba real confirmada abajo.

## [0.3.6] — Acceso con Google

- Inicio y vinculación OIDC de Google con PKCE, state, nonce y validación de firmas; integración con sesiones existentes y prevención de vinculación por correo. Microsoft fue retirado como método de autenticación sin eliminar modelos o datos compartidos.
- Confirmación independiente del correo cuando el proveedor no es autoritativo; vinculación y desvinculación protegidas por sesión reciente.
- Pruebas con proveedor simulado y MariaDB de pruebas. El usuario confirmó la vinculación y el acceso con Google real a una cuenta existente, corroborados por identidad, sesión y auditoría en MariaDB; el registro nuevo se probó con proveedor simulado. No se solicitan permisos de correo de eventos.
- Cerrada la subfase con el alcance actualizado; se retiraron endpoints, configuración e interfaz de autenticación Microsoft sin eliminar modelos ni datos compartidos. Se verificó nuevamente el acceso Google real a la misma cuenta.

## [0.3.5] — Verificación y recuperación

- Verificación y reenvío de correo, recuperación de contraseña, cambio verificado de dirección y revocación de sesiones; tokens de un solo uso con vencimiento y límites persistentes.
- Transporte transaccional Nodemailer, buzón local restringido, historial sin tokens e integración de invitaciones administrativas. SMTP real no probado.
- Migración aditiva aplicada tras copias locales en desarrollo y pruebas; las restauraciones siguen pendientes.

## [0.3.4] — Colaboradores y permisos

- Añadida gestión organizacional de membresías, permisos explícitos, invitaciones locales de un solo uso, transferencia y registros administrativos.
- La aceptación exige correo verificado; la verificación real corresponde a 3.5.
- Rol global independiente, supervisión paginada, administración de estados, control del registro y auditoría; los propietarios están protegidos y la suspensión revoca sesiones.
- Las migraciones aditivas se aplicaron en desarrollo y pruebas después de copias locales. Las restauraciones aún no se han probado; los resultados están en `PROGRESS.md`.

## [0.3.3] — Organizaciones y espacios de trabajo

- Creación transaccional de organizaciones y propietarios, selección por pestaña, edición, logotipos y archivo lógico.
- Validación de membresía y permisos en los endpoints de organizaciones; pruebas de aislamiento y renovación concurrente.
- Migración aditiva aplicada tras copia local en desarrollo y en la base de pruebas.

## [0.3.2] — Seguridad de sesiones

- Middleware de sesión, actividad, renovación con rotación y detección de reutilización del token anterior, revocación individual y masiva.
- Contadores persistentes de intentos, auditoría de acceso y respuestas genéricas de registro; perfil de seguridad para administrar sesiones.
- Migración aditiva aplicada en desarrollo y pruebas tras copia local; requisitos HTTPS en producción y pruebas de seguridad con datos ficticios.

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
