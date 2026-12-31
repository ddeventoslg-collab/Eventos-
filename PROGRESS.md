# Progreso

## Estado actual

### Fase 12 — renovación concurrente de sesiones

La causa raíz estaba en `requireSession`: al no encontrar el hash actual, trataba cualquier coincidencia con `previousTokenHash` como reutilización comprometida y revocaba de inmediato la sesión. Una renovación concurrente legítima que llegaba después de la rotación podía seguir usando la cookie anterior y activar esa revocación. El compare-and-swap de Prisma ya impedía dos rotaciones ganadoras; el fallo estaba en la respuesta al perdedor y en solicitudes protegidas que aún llegaban con la cookie anterior.

El backend conserva una única rotación mediante `updateMany` condicional. Reconoce la generación anterior durante una ventana de 30 segundos, derivada de `expiresAt - sessionDuration` sin cambiar el esquema. En ese período, una repetición de `POST /renew` devuelve 204 sin emitir otra cookie; los demás endpoints protegidos rechazan la cookie anterior con 401 sin revocar. Pasada la ventana, una repetición comprobada revoca atómicamente esa sesión y registra `auth.token_reuse`. La transacción bloquea y vuelve a comprobar la fila antes de revocar, para evitar carreras entre detecciones.

La pantalla de seguridad mantiene Web Locks cuando están disponibles. Si una lectura de perfil coincide con la aplicación de la cookie rotada y recibe 401 transitorio, reintenta una vez antes de redirigir. Vitest cubre dos renovaciones simultáneas, repetición de red, reutilización posterior a la ventana, auditoría y revocación, expiración y aislamiento entre sesiones y usuarios. Playwright cubre dos pestañas sin Web Locks y el flujo existente con Web Locks. No se cambió el esquema Prisma ni se creó una migración.

Límites residuales: durante la ventana de 30 segundos el token anterior no puede acceder a endpoints privados y su `POST /renew` no recibe un token nuevo, pero el servidor aplaza la clasificación como replay. Si se pierde por completo la respuesta que contenía la nueva cookie, la repetición no puede recuperar esa cookie; la interfaz comprueba la sesión durante dos segundos y, si sigue inválida, lleva al usuario al inicio de sesión. El modelo conserva solo el hash anterior inmediato, de modo que una generación más antigua deja de ser identificable después de otra rotación. Para guardar resultados idempotentes recuperables o detectar generaciones históricas sería necesario ampliar el modelo y justificar una migración, fuera del cambio actual.

Verificación del bloque: Vitest 23 archivos, 55/55; Playwright secuencial, 24/24 (incluye dos pestañas sin Web Locks, renovación y autenticación existentes); `format:check`, lint, typecheck y build aprobaron. Prisma confirmó 14 migraciones y `Database schema is up to date!`; no se cambió el esquema ni se aplicaron migraciones. Las pruebas escribieron exclusivamente en `eventflow_qr_test`. El build conserva los avisos conocidos de bundle principal superior a 500 kB y anotaciones de Zod descartadas por Rollup.

### Correcciones puntuales de interfaz y observabilidad

Se reemplazó el rótulo de la landing por “TODO CONECTADO” y se eliminó `AuthPage`, que estaba obsoleta; `/iniciar-sesion` continúa usando `RealAuthPage`. `DATABASE_URL` conserva su valor local predeterminado en desarrollo y test, y es obligatorio en producción. La API incluye `X-Request-Id` en las respuestas y registra fallos de salud de base de datos y errores globales con metadatos estructurados sin incluir mensajes, cookies, tokens ni contenido de solicitudes. No se avanzó de fase.

Validación real de este bloque: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test` (23 archivos, 55/55) y `npm.cmd run build` aprobaron. Vite conserva los avisos de anotaciones de Zod y del chunk principal de 514 kB. Test y build necesitaron ejecución fuera del sandbox porque esbuild falló con `spawn EPERM` dentro de él.

### Fase 11 — integración verificada localmente

Se implementaron dashboard y reportes multi-organización con indicadores y series de MariaDB, comparación de eventos, filtros, desglose de asistencia/formularios/certificación/comunicaciones y exportaciones XLSX, CSV y PDF. API y exports aplican permisos por módulo, aislamiento de organización y auditoría. No se añadieron migraciones.

Diagnóstico del incidente: MariaDBEventFlow114 estaba activo con PID 34212 y mysqld.exe de MariaDB 11.4.14. my.ini ya fijaba bind-address=127.0.0.1 y port=3307; el log registra “ready for connections” en 3307. El sandbox restringido impedía que sus procesos abrieran conexiones a loopback y produjo los 19 fallos Vitest anteriores. No era una avería de MariaDB ni se corrigieron sus archivos de configuración. Con ejecución local autorizada, las cuentas eventflow_app, eventflow_test y eventflow_migrate autenticaron contra sus bases previstas; Prisma confirmó 14 migraciones aplicadas y la API y el proxy Vite respondieron status: ok, con base ok.

Para evitar que Playwright agote límites al compartir un API de prueba, local-db.cjs marca el proceso con EVENTFLOW_TEST_MODE=1. Solo bajo esa variable los límites de prueba se elevan; los valores normales siguen en 600 solicitudes API y 30 intentos públicos de autenticación. npm run test: 23 archivos, 51/51 pruebas. Playwright secuencial: 23/23, incluido el panel de indicadores y descargas XLSX/CSV/PDF filtradas. format:check, lint, typecheck y build aprobaron. Vite advierte que el bundle principal mide 514 kB y Rollup descarta anotaciones @**PURE** de Zod. API (3000) y Vite (5173) quedaron activos. No se tocaron XAMPP, credenciales, datos de desarrollo ni migraciones. La subfase 3.7 permanece abierta; esta sección registra el bloque actual de Fase 12.

### Fase 10 completada funcionalmente

El usuario confirmó que el PNG muestra el QR y el PDF abre con el nombre de prueba y el remitente esperado. El endpoint oficial de revocación respondió HTTP 200 para el proyecto exclusivo de correo. La API detectó la pérdida de autorización, marcó la cuenta REAUTH_REQUIRED y pausó un único trabajo TEST. Los cinco mensajes previamente aceptados conservaron su estado. El usuario volvió a conceder acceso y confirmó la conexión. Gmail aceptó el mismo trabajo TEST en su segundo intento sin repetir el lote. No se comprobó recepción de este reintento. SMTP externo sigue sin prueba real.

### Subfase 10.1 — Gmail vinculado y envío real restringido

El usuario confirmó el proyecto de correo separado, la verificación del perfil y la vinculación. Se retiró el buzón temporal de verificación tras completar el ensayo (HTTP 204). Permanece el modo de pruebas de Gmail para una sola dirección, sin activar el transporte general. El buzón automatizado continúa aislado.

El retorno descartaba el parámetro iss que exige el documento de descubrimiento de Google. La biblioteca instalada rechazó el intento sin emisor o con emisor alterado antes de llamar al endpoint de tokens. Con el emisor correcto llegó al intercambio simulado. Se transmite ahora el valor original, validado en la interfaz, la API y el cliente OIDC. Se conservan state de un solo uso, nonce, PKCE, sesión y organización. El registro de fallos solo indica la categoría. Se mejoró el contraste del aviso oscuro.

La cuenta local desconectada se reutilizó como GOOGLE CONNECTED. Gmail aceptó al primer intento cinco mensajes reales dirigidos a la propia cuenta de prueba. El historial registra exactamente uno de cada tipo TEST, RECEIVED, CONFIRMED, QR y CERTIFICATE. Cada solicitud utilizó renovación de acceso. El usuario confirmó la recepción en Gmail de los cinco mensajes. Ver cierre y revocación arriba. La subfase 3.7 permanece abierta.

Pruebas específicas aprobadas en el entorno aislado con cinco comprobaciones Vitest de Gmail y comunicaciones y cuatro escenarios Playwright. Cubren emisor ausente, manipulado o repetido, estado, permisos, revocación simulada, personalización, adjuntos y modo oscuro. Formato, TypeScript, lint y build aprobados, con el aviso previo de tamaño de Vite.

### Fase 10 — Gestión y automatización de correos

El usuario confirmó las pruebas manuales de certificados. La Fase 9 queda completada funcionalmente y se conservan los pendientes detallados más abajo. Continúa abierta la subfase 3.7. No se repitió la auditoría de Prisma. Sin despliegue público ni inicio de la Fase 11.

Antes de migrar se guardaron en storage los volcados SQL eventflow_qr_test-before-mail-1798076884486.sql y eventflow_qr-before-mail-1798076885603.sql. Se comprobaron 25 tablas y el marcador final en cada uno. No se ensayó su restauración. Prisma generó el cliente y se aplicó 20261224030000_communications primero en pruebas y después en desarrollo, con 14 migraciones al día en MariaDB 11.4.14 del puerto 3307.

- Vitest aprobó 46 pruebas en 21 archivos sobre el entorno aislado. La integración de comunicaciones también pasó tras ampliar la cobertura de las nueve reglas y la baja. Se comprobó personalización separada para dos personas, PNG de acceso, PDF idéntico al original, validación de adjuntos, aislamiento por organización y rol, cifrado con contexto, reintento ante fallo temporal simulado, pausa y cancelación. La cola se leyó tras desconectar Prisma y se procesó en concurrencia. No se simuló un corte del servidor durante una transmisión real.
- Playwright aprobó 19 pruebas en tres grupos de 2, 1 y 16. La prueba de comunicaciones guardó la plantilla y una regla, salió de la página, descargó el MIME personalizado y verificó la vista de 375 px tras la transición. El comprobador PDF avisó de fuentes Symbol y ArialUnicode sin impedir la prueba.
- Formato, TypeScript, ESLint y build aprobados. Tras los ajustes finales se repitieron satisfactoriamente TypeScript, ESLint y build de la API y Playwright de comunicaciones. Vite avisa del paquete principal de 506,62 kB. Web y salud de API respondieron HTTP 200 y el endpoint privado de comunicaciones devolvió 401 sin sesión.
- Los mensajes de eventos permanecen en el buzón local. Gmail y SMTP implementados sin comprobación contra cuentas externas. Pendientes consentimiento real de envío, pruebas de proveedor, cuotas, revocación y conciliación de resultados inciertos. No se enviaron mensajes reales. Ver README para configuración y ARCHITECTURE para límites.

### Fase 9 — Certificados personalizados en local

La Fase 8 queda completada funcionalmente. El usuario verificó entradas, salidas y porcentaje. Se conservan debajo los hallazgos de rendimiento y la intermitencia de revocación de QR. La subfase 3.7 sigue abierta, sin repetir auditoría de Prisma. En ese momento la Fase 10 aún no se había iniciado.

Se guardaron en storage los respaldos SQL de desarrollo y pruebas previos a certificados. Se verificaron las 22 tablas y el marcador final en cada volcado, sin ensayo de restauración en esta fase. Prisma generó el cliente y aplicó `20261224020000_certificates` con tres tablas nuevas primero en eventflow_qr_test y luego en eventflow_qr. Se confirmaron 13 migraciones al día en MariaDB 11.4 del puerto 3307.

Vitest pasó 45/45 en 20 archivos. Se validaron origen, sesión, aislamiento entre organizaciones, denegación al operador de acreditación, rechazo de imágenes inválidas, umbral, excepciones y auditoría. Dos emisiones simultáneas devolvieron 200 y 409. La descarga permaneció idéntica tras editar la plantilla. Se comprobó la revocación, el bloqueo de reintentos sin referencia y la reexpedición con otro código.

Playwright pasó 18/18 en tres grupos (16 generales, inscripciones y certificados). En Chrome se probaron Carta vertical, A4 horizontal, movimiento y tamaño con ratón, deshacer, rehacer, logotipo, variable de formulario, asistencia real, vista previa y emisión de dos PDF en ZIP. La prueba de puntero se ajustó para desplazar la capa hasta hacerla visible. Se verificaron página única, dimensiones A4 y texto extraído del contenido PDF con nombre, ciudad, evento, intensidad y 100% de asistencia. Poppler renderizó el documento y jsQR leyó el enlace. Una sesión sin autenticar consultó la vigencia, comparó localmente el archivo original y otro diferente y confirmó la revocación. Se probó reexpedición desde el panel. La prueba usa pdftoppm en PATH. No depende de pdftotext.

Pasaron formato, ESLint, TypeScript y build. El paquete principal de Vite alcanzó 505,89 kB. Poppler avisó sobre fuentes de sistema Symbol y ArialUnicode, sin impedir la lectura de la muestra con las fuentes estándar. La API de salud, el editor, el panel y la consulta pública respondieron 200. La ruta privada sin sesión respondió 401.

Pendientes de validación manual y de escala. Probar fondos y firmas reales, impresión, lectores físicos y nombres fuera de la codificación de las fuentes estándar. Medir carga, duración del bloqueo por organización, consumo de memoria y crecimiento de los respaldos por PDF almacenados. Los lotes son secuenciales en la pestaña, sin cola persistente. Los enlaces locales solo funcionan donde se alcance el origen configurado. Los certificados ya emitidos requieren revocación explícita si después cambia la elegibilidad.

### Fase 8 — Control de asistencia local

El usuario confirmó manualmente generación y escaneo de QR. La Fase 7 queda completada funcionalmente. Se conserva pendiente documentar pruebas de cámaras físicas, dispositivos móviles y altavoces.

Se respaldaron eventflow_qr_test y eventflow_qr en storage antes de aplicar `20261224010000_attendance`. Se comprobaron las 20 tablas de cada volcado y su marcador de finalización. Estos respaldos no se restauraron en este ejercicio. Prisma generó el cliente y desplegó la migración de dos tablas con eventflow_migrate primero en pruebas y después en desarrollo. El estado de desarrollo confirmó 12 migraciones al día en 3307.

Vitest pasó 44/44 en 19 archivos tras corregir la creación anidada de una versión de formulario en la prueba ampliada. Se probaron las cuatro modalidades, cambios de umbral, fuera de horario, ausencia de sesión, aislamiento, denegación de correcciones al operador y de marcas con permisos de solo lectura QR, revocación, vigencia de la revisión y auditoría. Dos entradas QR simultáneas dieron ENTERED y DUPLICATE. Dos salidas manuales simultáneas dieron 200 y 409. Se verificó la conservación de tres revisiones tras una anulación.

Formato, ESLint, TypeScript y build pasaron. Vite avisó del tamaño del paquete principal de 500,09 kB. Salud de la API, panel de asistencias y escáner devolvieron 200 en desarrollo. La API privada de asistencia devolvió 401 sin sesión. Falta medir el rendimiento con grandes volúmenes de historial y múltiples puntos de acceso. El panel carga la lista completa de confirmados. El bloqueo serializa escrituras por organización.

La subfase 3.7 sigue abierta. Sin despliegue público. Fase 9 sin iniciar. Los requisitos de correo de la Fase 10 están en ROADMAP.md.

Playwright pasó los 17 casos en dos grupos (1 y 16). El flujo de 375 px probó plan de entrada/salida, registro con identificador QR, recarga, salida manual, 100%, corrección, historial y descarga CSV. En ejecuciones previas se corrigió la preparación de la navegación aislada y se repitieron casos interrumpidos por la recarga del servidor. En una ejecución conjunta falló la revocación de un QR tras completar el flujo de asistencia. El recorrido completo pasó con su propia API de pruebas. La causa de esa intermitencia queda sin confirmar. No se modificaron los límites de solicitudes.

### Fase 7 — Emisión y verificación QR

Antes de la migración se comprobaron dos respaldos SQL en storage con las 19 tablas originales y el marcador de finalización. La migración aditiva `20261223220000_qr_passes` se aplicó con eventflow_migrate primero en eventflow_qr_test y luego en eventflow_qr. Prisma confirmó 11 migraciones al día en MariaDB 11.4. La clave QR local está en el archivo ignorado de la API. Debe conservarse por separado de los volcados SQL.

Vitest pasó 44/44 en 19 archivos. La confirmación y la regeneración concurrentes devolvieron 200 y 409 en cada par. Se verificaron la generación para registros anteriores, la exclusión de revocados del lote, los permisos de operador y organizador, las denegaciones por origen y sesión, los límites de solicitudes, el aislamiento y la auditoría. Se distinguieron códigos inválidos, desconocidos, revocados y de otro evento, inscripciones canceladas o rechazadas y eventos cerrados o cancelados.

En Chrome a 375 px se descargó el PNG y se comprobó su igualdad con el PNG incluido en el ZIP. Otro ZIP contenía dos imágenes distintas. El lector verificó la imagen, un identificador manual y un flujo de vídeo virtual creado con el PNG descargado. Se probaron la selección de cámara, los dos avisos de sonido mediante reproducción en el navegador, la regeneración y la revocación. Quedan sin comprobar cámaras físicas, altavoces y dispositivos móviles reales. El ZIP se prepara en la memoria del navegador. Falta medir la exportación a gran escala.

Playwright terminó con 17/17 en Chrome. En la primera ejecución completa falló la aceptación de una invitación. Se redujo la preparación duplicada de eventos y formularios con altas por la API real de pruebas, manteniendo las comprobaciones de autenticación y los límites del servidor. Pasaron ESLint, TypeScript, formato y build. Se separó la carga del escáner del paquete inicial. Rollup descartó dos anotaciones en comentarios de Zod. El servidor devolvió 200 para salud, participantes, escáner y avisos WAV, y 401 para el listado de eventos del escáner sin sesión.

En la Fase 7 el escaneo solo verificaba validez. La Fase 8 conserva ese modo como opción predeterminada.

### Fase 6 — Inscripciones y gestión de participantes

Completada en el commit local `26eee80`. El usuario confirmó sus pruebas manuales de formularios e inscripciones.

Se respaldaron eventflow_qr y eventflow_qr_test en storage. Ambos volcados SQL incluyeron las 18 tablas y el marcador de finalización. La migración aditiva `20261223210000_registrations` se aplicó con eventflow_migrate primero en pruebas y después en desarrollo. El cliente se regeneró sin actualizar dependencias. Prisma confirmó diez migraciones al día.

El portal permite inscribirse sin cuenta y el panel permite configurar un formulario publicado por evento. La prueba de concurrencia con dos solicitudes para un único cupo devolvió una respuesta 201 y una 409. La prueba del navegador detectó un conteo desactualizado al cambiar de Inscripciones a Participantes. Se corrigió la consulta al navegar entre paneles y se repitió el flujo con un visitante sin sesión y un administrador en ventanas independientes.

Vitest pasó 43/43 en 18 archivos, incluidos los 12 tipos de respuesta, aislamiento entre organizaciones, permisos parciales, duplicados, aforo, control de versión, rechazo de envíos fuera de plazo, cancelación y límite de solicitudes. Pasaron ESLint, TypeScript y build. Rollup descartó dos anotaciones de comentarios de Zod. El portal móvil y el panel superaron la prueba de inscripción sin cuenta, edición, alta manual, confirmación, rechazo y descarga de CSV filtrado con una celda de prueba protegida. No se abrió el CSV en Excel.

Playwright terminó con 17/17 en Chrome con tres trabajadores. En dos ejecuciones anteriores falló el recorrido de invitaciones. La prueba nueva ahora prepara su evento por la API real para reducir el tráfico repetido sin cambiar los límites del servidor. El formato también pasó.

Límites del entorno local. El panel procesa en memoria los registros del evento, el limitador por IP se reinicia con la API y el enlace localhost se usa en el mismo equipo. El consentimiento es un texto básico para pruebas que requiere revisión previa al uso con datos reales. La subfase 3.7 sigue abierta. No hay despliegue público ni funcionalidades de Fase 7.

### Fase 5 — Constructor de formularios

Completada en el commit local `a5ab9c6`. El usuario confirmó la creación manual de formularios.

Se comprobaron los respaldos SQL de las 16 tablas originales en cada base antes de aplicar `20261223200000_forms`. La cuenta de pruebas rechazó CREATE en la primera instrucción. Tras verificar la ausencia de tablas parciales, se marcó el intento fallido como revertido y se aplicó la migración con eventflow_migrate en pruebas y desarrollo. Se regeneró el cliente existente y Prisma confirmó nueve migraciones al día. No se ampliaron permisos.

Playwright pasó 16/16 en Chrome. El flujo nuevo comprobó el constructor con tema oscuro a 375 px, carga de imagen, duplicación, orden, eliminación, selección múltiple obligatoria, guardado y recarga, vista previa y dos versiones con lectura de la primera. Pasaron ESLint, TypeScript y build. Rollup descartó dos anotaciones de comentarios de Zod durante la compilación. La página local y la salud de la API respondieron con 200. La ruta privada sin sesión devolvió 401.

Vitest pasó 30/30 y Prettier aprobó el formato. La integración comprobó los 14 tipos de elementos, validaciones, rechazo de accesos cruzados y de ediciones desactualizadas, permisos, auditoría y publicación concurrente de una misma revisión. Una petición publicó y la otra recibió HTTP 409. Se comprobó que la primera versión conserva su contenido tras editar y volver a publicar.

Solo se publican versiones internas. No se inició la Fase 6. La deuda de 3.7 permanece abierta.

### Fase 4 — Gestión local de eventos

Completada con el commit local `96eec90`. El usuario confirmó en el navegador que funcionan la creación de eventos, los filtros y la cancelación.

Se respaldaron las bases de desarrollo y pruebas en storage antes de aplicar la migración aditiva 20261223190000_event_details en ambas. Cliente generado y ocho migraciones al día en desarrollo. La API y la interfaz ya permiten crear, consultar, editar, publicar, finalizar y cancelar eventos. La agenda del panel consulta los próximos publicados.

En eventflow_qr_test pasaron 29/29 pruebas Vitest y 15/15 Playwright en Chrome. Se probaron permisos explícitos de lectura y cancelación, suspensión de membresía, acceso cruzado entre dos organizaciones del mismo usuario, validaciones, transiciones y auditoría. En móvil de 375 px se comprobó el recorrido de creación, edición, publicación, búsqueda, cancelación y recarga. La finalización se comprobó por API. Las pruebas de OAuth usan el proveedor de pruebas. Pasaron formato, ESLint, TypeScript y build. En desarrollo respondieron el panel y la ruta de salud con HTTP 200 y la API privada sin sesión con 401.

**Deuda técnica abierta de 3.7.** Se suspendió la corrección de los cuatro hallazgos altos previamente registrados en el árbol de Prisma. Sin nueva auditoría ni cambios de dependencias. Siguen pendientes la concurrencia en la renovación de sesiones, la situación de Aria en XAMPP, el ensayo de reversión con escrituras posteriores, la validación del transporte real de correo y la revisión de privacidad y conservación de datos. Uso exclusivamente local, sin autorización de despliegue.

### Antecedentes de la migración del servidor

MariaDB Community 11.4.14 LTS en 3307 es el motor oficial. La API respondió ok y Windows confirmó la conexión en 3307. Respaldo restringido de la configuración anterior en storage/pre-switch-20261222200326. Antes del corte coincidieron las 78 filas de desarrollo. Pruebas conservó las 5033 claves originales, con 1135 filas adicionales, siete contadores de autenticación modificados y una fecha de configuración actualizada durante los ensayos.

Verificación posterior al cambio. Prisma informó siete migraciones aplicadas con eventflow_migrate. Vitest 28/28 y Playwright 14/14 en Chrome con eventflow_test y buzón simulado. Aprobados lint, typecheck y build. La API y su proxy respondieron con la conexión a 3307. El usuario confirmó el acceso a su cuenta habitual de Google y el conteo de auth.oauth_login aumentó de cuatro a cinco en desarrollo. Es una escritura posterior al corte que debe preservarse en cualquier reversión. La subfase 3.7 sigue abierta.

## Historial previo al cambio

**3.7 abierta, cambio de conexión pendiente.** En 3307 se retiraron las dos concesiones de PUBLIC sobre test y las bases con prefijo test_. El inventario conservó las mismas ocho bases. Tras reiniciar solo MariaDBEventFlow114 coincidieron las huellas de las 32 tablas (78 filas de desarrollo y 5618 de pruebas). Se comprobaron los permisos efectivos y las denegaciones entre cuentas descritas en SECURITY_AUDIT_FASE3.md. Las 16 tablas de desarrollo también coincidieron con el origen en 3306.

Prisma confirmó siete migraciones al día en cada base. Vitest aprobó 28/28. Playwright pasó de 13/14 a 14/14 tras exigir la confirmación de registro y volver a consultar el buzón local si el mensaje aún no aparece. Google simulado. Tras las pruebas quedaron 6168 filas de pruebas y las mismas 78 de desarrollo. CHECK TABLE aprobó en las 32 tablas y las 32 relaciones verificadas no presentaron huérfanos. Repetir la comparación de desarrollo con escrituras pausadas antes del cambio.

Ensayo de migración completado en MariaDB 11.4.14. Servicio MariaDBEventFlow114 con copia de my.ini, parada y arranque verificados antes de importar y escucha en 127.0.0.1:3307. Las copias de desarrollo y pruebas con sufijo 20261222235631 se restauraron en bases vacías usando solo CREATE TABLE e INSERT. Se excluyó mysql. Comparación antes de las pruebas sin diferencias frente a 3306 en 78 y 5033 filas respectivamente. Cada base pasó CHECK TABLE en 16 tablas, 16 referencias sin huérfanos y siete migraciones vigentes según Prisma. Desarrollo conserva dos usuarios, una identidad Google, cero organizaciones y 37 entradas de auditoría.

Pasaron formato, lint, tipos, compilación y 28/28 Vitest. Playwright en Chrome pasó de 13/14 por tiempo agotado a 14/14 al ampliar de 30 a 90 segundos el recorrido de registro, organizaciones y sesiones. Google simulado, correo local. Las pruebas añadieron datos solo a eventflow_qr_test de 3307. Acceso cruzado denegado en ambos sentidos. En ese ensayo se detectaron permisos adicionales de PUBLIC en 3307, retirados posteriormente. Pendientes Google real en destino y autorización de cambio. La conexión principal sigue en 3306.

Fases 1 y 2 implementadas. Fase 3 autorizada y en curso; no está lista para uso real.

## Subfases de la Fase 3

- 3.1: registro e inicio de sesión tradicionales, cierre y sesión básica implementados y verificados contra `eventflow_qr_test` y Chrome.
- 3.2: gestión de sesiones y protección de rutas implementadas.
- 3.3: organizaciones y espacios de trabajo implementados y verificados.
- 3.4: usuarios, colaboradores, roles y permisos implementados y verificados en entorno local, con las limitaciones señaladas abajo.
- 3.5: recuperación de contraseña y verificación de correo implementadas para pruebas locales; SMTP real no verificado.
- 3.6: cerrada con el alcance actualizado. Los métodos oficiales son correo y contraseña o Google. La vinculación y el acceso a una cuenta existente fueron verificados con Google real; el registro nuevo con Google se verificó con proveedor simulado.
- 3.7: auditoría en curso con XAMPP conservado como origen histórico; la fase 3 permanece abierta.

## Fase 3 — avance parcial

- Incidente Aria: `CHECK TABLE` encontró errores en 16 tablas de `mysql`; `mysql.global_priv` mostró una advertencia de tamaño con estado `OK`. Las 16 tablas de cada base `eventflow_qr` y `eventflow_qr_test` y las 15 de la copia restaurada pasaron la comprobación sin errores; Prisma informó siete migraciones aplicadas en desarrollo y pruebas. Estas comprobaciones no descartan todos los daños lógicos. Se generaron copias SQL nuevas de desarrollo y pruebas; el volcado de `mysql` quedó incompleto por el error 176. Con autorización se detuvo MariaDB y se creó `storage/mariadb-offline-aria-20261223000147`, con 237 archivos cotejados; la copia conserva también la corrupción existente. Posteriormente se autorizó QUICK solo en mysql.time_zone con resultado OK. Quedan 14 tablas señaladas en la instalación anterior.
- Cierre de 3.6: Microsoft se retiró como proveedor de autenticación y se conservaron los modelos y datos existentes. En la base de desarrollo no había identidades Microsoft ni cuentas dependientes exclusivamente de ese acceso; en la base de pruebas se comprobó que una identidad heredada se conserva y no se cuenta como acceso válido. Se retiraron sus rutas y variables exclusivas de autenticación. El usuario volvió a acceder con Google real a la misma cuenta tras el cambio; una consulta de solo lectura confirmó su identidad Google, sesiones activas y eventos de acceso. El registro nuevo con Google se comprobó únicamente con proveedor simulado. La autorización futura de envío desde la cuenta del organizador sigue siendo independiente.
- Verificaciones del cierre: 28/28 pruebas Vitest, más repetición de 2/2 pruebas de integración OAuth tras añadir el caso de identidad heredada; 14/14 pruebas Playwright con `eventflow_qr_test`, incluidas autenticación, registro, sesiones, permisos y Google simulado. `format:check`, `lint`, `typecheck` y `build` aprobaron. La verificación real no incluyó crear una cuenta nueva con Google.
- Google real: el usuario confirmó la vinculación explícita desde el perfil, el cierre de sesión y el acceso posterior a la cuenta existente. Una consulta de solo lectura en MariaDB confirmó una identidad Google vinculada a esa cuenta, una sesión activa y eventos `auth.oauth_linked` y `auth.oauth_login`. La prueba no cubre registro nuevo ni otros tipos de cuenta Google. El correo local de la cuenta aún no está verificado; vincular Google no altera ese estado.
- Diagnóstico anterior de acceso Google: las pruebas con proveedores simulados distinguen `consent_missing` cuando se intenta acceder con una identidad nueva desde Inicio de sesión y `email_in_use` si se intenta registrar con consentimiento una dirección ya existente. En ambos casos la respuesta pública sigue siendo genérica; no se vincula por correo. Antes de la vinculación confirmada arriba se observó registro público habilitado y ninguna identidad Google; el motivo exacto de aquel intento no se guardó. Los diagnósticos nuevos solo registran categorías predefinidas, sin correos, códigos ni tokens.
- Verificaciones de este ajuste: 28/28 pruebas Vitest con `eventflow_qr_test`; 2/2 recorridos Playwright de OAuth simulado, incluyendo cuenta local, vinculación explícita, cierre y acceso posterior sin duplicados. Formato, lint, tipos y compilación aprobaron.
- Diagnóstico anterior de Google: el endpoint oficial de tokens devolvió `invalid_client` con la configuración inicial. Tras la corrección del usuario, devolvió `invalid_grant` al usar un código ficticio, sin volver a rechazar al cliente. Se agregó una categoría de diagnóstico sin datos sensibles y un mensaje específico. La suite completa pasó con 28/28 pruebas en `eventflow_qr_test` y transporte simulado; 8/8 pruebas Playwright de interfaz y OAuth simulado también aprobaron. Formato, lint, tipos y compilación aprobaron.
- 3.6: acceso OIDC y registro, vinculación explícita y desvinculación con sesión reciente, control del último método y auditoría. Google requiere `email_verified`; los correos Google no autoritativos requieren confirmar el buzón en el mismo navegador antes de crear una cuenta. No se enlazan cuentas por correo ni se solicitan permisos de envío.
- Los estados OAuth y registros pendientes viven en memoria durante diez minutos; no sobreviven a un reinicio ni funcionan entre varias instancias. No se guardan tokens del proveedor.
- Microsoft se retiró del alcance de autenticación por decisión del usuario. Los modelos compartidos y los datos existentes se conservan; en la base de desarrollo no había identidades de Microsoft ni cuentas dependientes exclusivamente de ese acceso. La futura autorización de correo es independiente. No se aplicaron migraciones de base de datos para 3.6.
- Verificación de 3.6: 26/26 pruebas Vitest en 13 archivos, incluidas integraciones con `eventflow_qr_test` y comprobaciones del protocolo OIDC con un proveedor local simulado; 11/11 pruebas Playwright, incluido el registro y la vinculación con proveedores simulados. `format:check`, `lint`, `typecheck` y `build` aprobaron. No se enviaron correos reales.
- Continúan pendientes las cuatro alertas altas de Prisma, la prueba de restauración de copias SQL, las renovaciones concurrentes de sesión, la interfaz del propietario para restaurar organizaciones archivadas y la cuenta administrativa local de MariaDB sin contraseña. SMTP real sigue sin probarse.

- 3.5: verificación y reenvío, recuperación y cambio verificado de correo, revocación de sesiones, límites persistentes y auditoría integrados con MariaDB. El buzón local solo está disponible con activación explícita en desarrollo; no se enviaron correos reales. SMTP institucional está preparado pero no verificado, y los reintentos no constituyen una cola duradera.
- Se guardaron `storage/eventflow_qr_before_35_20261221_193014.sql` y `storage/eventflow_qr_test_before_35_20261221_193014.sql` antes de aplicar `20261221193000_auth_transactional_mail` en ambas bases. Prisma confirmó las siete migraciones aplicadas. La restauración de copias no se ha ensayado.
- Verificación local de 3.5: 21/21 pruebas Vitest contra `eventflow_qr_test` y 10/10 Playwright con Chrome y buzón en memoria; formato, lint, tipos y compilación aprobados. Los casos incluyen enlaces caducados, inválidos, sustituidos y concurrentes, revocación de sesiones, cambio de correo y límites persistentes. No se probó SMTP real.
- Se mantienen las cuatro alertas altas del árbol Prisma, el riesgo de revocación preventiva en renovaciones concurrentes y la falta de interfaz de restauración de organizaciones para el propietario. Se observó acceso administrativo local a MariaDB sin contraseña; no se han cambiado sus credenciales.

- Cierre local de 3.4: se agregó superadministrador independiente de membresías, supervisión paginada, suspensión y reactivación, revocación de sesiones de usuarios suspendidos, control del registro y auditoría global. El registro y las invitaciones no conceden el rol; la asignación inicial requiere intervención administrativa fuera de la aplicación. No se ha preparado para producción.
- Después de la reparación de Aria comunicada por el usuario, la conexión TCP y Prisma respondieron; `mysqlcheck --check` informó OK en las 13 tablas existentes de cada base antes de la nueva migración. Prisma no detectó diferencias entre el esquema real y el modelo en ninguna de las dos bases. Estas comprobaciones no equivalen a una auditoría completa de integridad lógica ni validan todas las bases o tablas del sistema.
- Las copias `storage/eventflow_qr_before_superadmin_20261221_190023.sql` y `storage/eventflow_qr_test_before_superadmin_20261221_191238.sql` finalizaron correctamente antes de aplicar `20261221190000_platform_administration` en desarrollo y pruebas. Las seis migraciones figuran aplicadas en ambas bases. No se ha ensayado la restauración de las copias.
- Verificaciones recientes: 19/19 pruebas Vitest con `eventflow_qr_test` y 9/9 Playwright con Chrome; formato, lint, tipos y compilación aprobados. El recorrido de aceptación usa una cuenta ficticia marcada como verificada exclusivamente en pruebas. La comprobación concurrente enfrenta transferencia de propiedad y suspensión global.
- El 21 de diciembre, `npm audit` volvió a reportar cuatro entradas altas (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`), también con `--omit=dev`; propone Prisma 7.10.1, una actualización principal no aplicada ni probada. Continúan pendientes la posible revocación preventiva ante renovación simultánea y la recuperación y verificación reales de correo. El superadministrador puede reactivar organizaciones suspendidas; el propietario todavía no dispone de interfaz propia para restaurar las archivadas. No se han enviado correos ni implementado OAuth.

- Avance anterior de 3.4: se implementaron listas y cambios de membresía, invitaciones locales, roles organizacionales, permisos explícitos, aceptación solo con correo verificado, transferencia con confirmación y auditoría.
- La migración `20261210180000_collaborators` se aplicó en desarrollo y pruebas durante la sesión anterior, tras la copia `storage/eventflow_qr_before_34_20261210_152422.sql`. El volcado tiene marcador de terminación y está excluido de Git; su restauración no se ha probado.
- En la sesión anterior pasaron 16/16 pruebas Vitest contra MariaDB y el recorrido Playwright de invitación/suspensión; una ejecución conjunta mostró un fallo en el recorrido de organizaciones, pendiente de diagnóstico. Esas ejecuciones preceden los últimos cambios y deben repetirse.
- En la sesión actual pasaron formato, lint, tipos y compilación; también pasaron las dos pruebas unitarias nuevas de permisos. La suite completa obtuvo 9 aprobadas y 7 fallidas porque Prisma no pudo conectar a `127.0.0.1:3306`. Las 6 pruebas visuales Playwright con API simulada pasaron; el recorrido real y las integraciones deben repetirse cuando MariaDB responda.
- Riesgos aún abiertos: cuatro alertas altas transitivas del árbol de Prisma, restauración no ensayada, posible revocación preventiva en renovaciones simultáneas y ausencia de interfaz para restaurar organizaciones archivadas. No se han enviado correos ni se ha implementado OAuth.

- 3.3: creación transaccional de organización, propietario y auditoría; listado de membresías activas, consulta y edición autorizadas, archivo lógico por propietario y logotipos PNG/JPEG/WebP recodificados con Sharp. El logo se configura después de crear la organización. El correo de contacto no autoriza envíos.
- El contexto de organización se guarda por pestaña en `sessionStorage` y no es una credencial: el backend comprueba la membresía y el estado de organización en cada solicitud. El selector valida el identificador contra el servidor. Los módulos futuros requieren aplicar el mismo aislamiento; no se han verificado módulos inexistentes.
- Se agregó la migración `20261210170000_organization_details` en desarrollo y pruebas, tras crear `storage/eventflow_qr_before_33_20261210_150340.sql`; la copia está excluida de Git y su restauración aún no se ha ensayado.
- Se verificó la creación de dos organizaciones, dos cuentas aisladas, edición, cambio de contexto, membresía inactiva, rol sin permisos, organización archivada, manipulación de IDs, carga de logo y navegación entre pestañas. Una prueba ejecuta renovaciones simultáneas y confirma que como máximo una usa el token anterior; la revocación preventiva concurrente sigue siendo una limitación conocida.
- Verificaciones de 3.3: 15/15 pruebas Vitest con MariaDB aislada; 7/7 Playwright (el recorrido real usa una cuenta y dos pestañas; el aislamiento entre dos cuentas se comprueba en la API); lint, tipos, formato y build aprobados. La restauración de organizaciones archivadas aún no tiene interfaz.

- 3.2: middleware central de sesión, expiración y última actividad, renovación explícita con rotación, detección de reutilización del token inmediatamente anterior y revocación de la sesión afectada. La detección no conserva una cadena completa de generaciones; solicitudes concurrentes que usen una cookie anterior tras renovar pueden provocar una revocación preventiva.
- El perfil permite consultar y revocar sesiones propias, cerrar otras o todas, renovar y consultar actividad. Se validan Origin y cookies HttpOnly/SameSite=Strict; en producción se exige HTTPS en los orígenes CORS y cookies Secure.
- Los intentos de acceso se limitan por cuenta con un contador persistente y una ventana de 15 minutos, además del límite por IP en memoria. La respuesta de registro es genérica tanto para cuentas nuevas como duplicadas. Los bloqueos por cuenta pueden permitir denegación temporal por terceros y deberán reforzarse en la auditoría integral.
- La migración `20261210160000_session_security` se aplicó en desarrollo y pruebas. Se generó una copia previa en `storage/eventflow_qr_before_32_20261210_144303.sql`, excluida de Git; no se probó su restauración.
- Verificación de 3.2: 13/13 pruebas Vitest con `eventflow_qr_test`, incluyendo expiración, revocación individual y masiva, rotación, reutilización, CSRF, cookie manipulada y límite persistente tras recrear la aplicación; 7/7 pruebas Playwright, incluida la página de seguridad y renovación real. Formato, lint, tipos y compilación aprobados.
- El aislamiento verificado cubre exclusivamente los endpoints de organizaciones. El middleware debe aplicarse a cada ruta privada futura junto a la autorización por recurso. La política de contraseñas, recuperación, verificación de correo y OAuth permanecen en subfases posteriores.

- Se definieron modelos Prisma y una migración SQL aditiva para tokens de verificación y recuperación, consentimientos, invitaciones y auditoría. La migración se aplicó correctamente en `eventflow_qr` y en la nueva base independiente `eventflow_qr_test`.
- Antes de migrar se creó `storage/eventflow_qr_backup_20261210_140831.sql` mediante mysqldump; se verificó su tamaño y el marcador de finalización, pero no se ha ensayado una restauración. `storage` está excluido de Git y puede contener datos sensibles.
- Se implementaron primitivas aisladas para bcrypt, tokens aleatorios con hash, JWT de corta duración, validación de registro y una política inicial de permisos. Son funciones de base, no endpoints ni autenticación funcional; sus pruebas son unitarias y usan datos ficticios.
- Verificaciones del avance parcial: `format:check`, `lint`, `typecheck` y `build` aprobados; Vitest 9/9 pruebas aprobadas; Playwright 6/6 pruebas de la interfaz previa aprobadas usando el puerto alternativo 5174. No se ejecutaron pruebas de integración de autenticación ni aislamiento real entre organizaciones.
- MariaDB estaba activa en la sesión actual y Prisma confirmó ambas migraciones aplicadas. La prueba de integración de solo lectura confirmó que la conexión usa `eventflow_qr_test` y que las dos migraciones están aplicadas; no verifica aún aislamiento de datos de organizaciones.
- Verificación actual: 10/10 pruebas Vitest (incluida la integración con MariaDB de prueba), 6/6 Playwright, lint, tipos, formato y build aprobados.
- Auditoría npm: se reportan 4 vulnerabilidades de severidad alta en el árbol de Prisma (`prisma`, `@prisma/config`, `deepmerge-ts` y `effect`); npm propone una actualización principal de Prisma. No se aplicó automáticamente una actualización incompatible.
- Pendientes: renovación avanzada de sesiones, verificación de correo, recuperación, OAuth, organizaciones, roles persistentes, invitaciones, perfil y autorización por recurso. Las rutas visuales administrativas exigen una sesión válida; todavía no hay endpoints de negocio administrativos. No usar con datos reales ni exponer a internet.
- 3.1 usa sesión opaca aleatoria, hash en MariaDB y cookie HttpOnly SameSite=Strict (Secure en producción); la cookie se revoca en servidor. Los POST de autenticación comprueban Origin y tienen límite por IP en memoria. La verificación de correo todavía no existe; las funcionalidades de negocio permanecen pendientes.
- Las pruebas de 3.1 verificaron registro, duplicados, hash, credenciales, `me`, revocación con repetición de cookie, rechazo CSRF, recarga y recorrido real en Chrome con base de pruebas. Las cuentas ficticias creadas durante pruebas permanecen únicamente en `eventflow_qr_test`.
- Al cierre de 3.1, Google y Microsoft todavía no estaban integrados ni probados y no se habían enviado correos.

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

- Continuar la implementación e integración de autenticación y aislamiento de la Fase 3; la base de pruebas independiente ya está disponible.
- Antes de un despliegue o uso fuera de desarrollo: reemplazar los secretos locales si se exponen, crear los clientes OAuth reales, registrar URI de redirección definitivas y completar la verificación de proveedores necesaria.
- La identidad de autor de Git se configuró y verificó localmente; la Fase 1 quedó en el commit `d527986`.
- La validación de remitentes y el cifrado de tokens de correo todavía no están implementados; el esquema inicial por sí solo no impide vincular un evento con una cuenta de correo de otra organización. Deben implementarse y probarse en las fases correspondientes antes de usar datos reales.
- Las dos pruebas automatizadas de salud simulan la consulta de base de datos; la conectividad real se verificó por separado. La API escucha en todas las interfaces de red por defecto, por lo que debe restringirse o protegerse antes de exponerla fuera del entorno local.

No hay errores críticos identificados. Vitest y Vite requieren ejecutar su proceso auxiliar `esbuild` fuera del sandbox de esta sesión; fuera de ese aislamiento, ambas verificaciones finalizaron correctamente.
