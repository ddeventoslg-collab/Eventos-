# Arquitectura

## Indicadores y exportaciones por organización

GET /api/organizations/:organizationId/reports usa la sesión y la membresía vigentes, reports:read y events:read. Verifica los dos identificadores de evento contra el catálogo de la organización y valida fechas y estados con Zod. Aplica permisos adicionales por sección. Los datos de participantes requieren participants:read y las respuestas requieren además forms:manage. La asistencia requiere attendance:manage, la certificación certificates:manage y la exportación de certificados requiere ambos. Para mensajes se exigen communications:manage y emails:history.

El panel resumido omite catálogo y respuestas. Las consultas proyectan los campos necesarios y agrupan por evento y versión para evitar una consulta por participante. El resumen omite correos, nombres de participantes, respuestas libres, MIME, códigos y documentos. La API entrega descargas privadas sin caché y audita actor, organización, tipo y formato. Se reutiliza fflate 0.8.4 para empaquetar Open XML con cadenas explícitas. CSV emplea BOM, punto y coma y protección contra fórmulas. PDF usa pdf-lib, paginación horizontal A4 y Helvetica. Los caracteres fuera de la fuente se sustituyen por un signo de interrogación, por lo que conviene usar XLSX o CSV para texto multilingüe.

- Inscripciones incluye todos los estados. Ocupación divide pendientes y confirmados entre la suma de aforos definidos, excluyendo eventos sin límite de ambos términos. La asistencia divide confirmados con al menos una entrada vigente entre confirmados. Cada inscripción cuenta una vez por evento y una vez por día de bloque.
- La última revisión por bloque prevalece. Para el porcentaje individual se exige salida en modo PAIR. Se distingue el mínimo del plan de asistencia de los mínimos por tipo de certificado. Emitidos incluye revocaciones y reexpediciones históricas. Pendientes cuenta cada combinación de confirmado y política aplicable sin certificado vigente que cumple el mínimo en un evento publicado o finalizado.
- La evolución diaria recoge hechos registrados, agrupados en Bogotá, sin interpolar días ni reconstruir estados históricos inexistentes. Los correos se distinguen por estado y la aceptación del proveedor usa la última actualización del trabajo aceptado. No implica entrega.
- Los filtros de inicio delimitan la selección de eventos. El cálculo y la generación de archivos se realizan en memoria por solicitud. No se midió carga extrema. Para volúmenes elevados conviene acotar la selección y evaluar exportación por lotes.

## Comunicaciones por organización

La API valida membresía, permisos de eventos, participantes y comunicaciones, propiedad del remitente y permisos de adjuntos. La conexión Gmail usa OAuth separado con estado, nonce, PKCE y retorno vinculado a sesión y organización. SMTP restringe servidores y exige TLS. Las credenciales persistentes usan AES-256-GCM con contexto de organización y dirección. Desconectar retira el secreto local y pausa trabajos. Al cambiar de remitente se desactivan las reglas para su revisión.

Las operaciones de negocio encolan en MariaDB dentro de su transacción. MailRule configura cada disparador y MailTemplate versiona las ediciones mediante revisión. MailJob usa huellas únicas para disparadores y claves de lote para reintentos del mismo comando. Una nueva solicitud con otro lote constituye un envío nuevo. Se compone un MIME por persona y se valida la vigencia del adjunto. El buzón local guarda el MIME privado. Gmail utiliza [messages.send](https://developers.google.com/workspace/gmail/api/guides/sending). La baja promocional cancela trabajos pendientes. El operador debe clasificar correctamente el contenido.

El proceso de API reserva trabajos bajo bloqueo de organización y transición condicional, libera la transacción antes de transmitir y vuelve a validar el remitente. Intervalos mínimos por cuenta externa de 3 segundos en Gmail y 6 en SMTP, con límite local configurable de 100 por 24 horas por defecto. Los fallos temporales explícitos admiten tres reintentos tras 30, 120 y 480 segundos. Una transmisión incierta o en curso durante más de cinco minutos pasa a UNKNOWN y requiere conciliación manual para evitar duplicados. No hay garantía de entrega ni de retirada de una transmisión ya iniciada.

Antes de producción se deben probar credenciales, revocación y cuotas reales, validar retención de MIME y auditorías, analizar archivos contra malware y medir la cola con volúmenes representativos. La validación estructural de PDF e imágenes tiene alcance limitado.

## Certificados

`20261224020000_certificates` añade tres tablas en MariaDB. CertificateTemplate conserva versiones inmutables agrupadas por organización y serie. Certification fija la plantilla, intensidad, umbral y revisión por organización, evento y tipo. Certificate conserva el PDF original, su huella, los datos públicos mínimos, el criterio aplicado, porcentaje, referencia a la inscripción y plantilla, estado y justificaciones. Las claves compuestas limitan los vínculos a la organización. El índice único por organización, inscripción, tipo y active admite un vigente y múltiples históricos con NULL.

Las rutas bajo `/api/organizations/:organizationId/certificates` exigen sesión, organización activa, certificates:manage, participants:read y events:read. Revocar exige además certificates:revoke. Las escrituras vuelven a validar permisos bajo bloqueo de organización. La emisión comprueba el estado del evento y la inscripción, la versión de criterios, el historial anterior y el cálculo de asistencia reutilizado de la Fase 8. La reexpedición requiere el identificador de la última emisión revocada. AuditLog conserva actor, acción, hora y referencia. Los cambios posteriores de asistencia o plantilla no reescriben el documento emitido.

El diseño usa milímetros y coordenadas relativas. Zod valida límites, hasta 40 capas y dimensiones de 100 a 600 mm por lado. Sharp comprueba tipo, decodifica y vuelve a codificar sin metadatos, con límites de 12 megapíxeles por imagen y 24 en total. pdf-lib genera texto vectorial en fuentes PDF estándar y ajusta el texto por línea. Los caracteres fuera de WinAnsi o textos que no caben requieren revisión. qrcode genera el QR de verificación. El navegador solicita una emisión por transacción con pausa entre documentos, admite detener el lote y prepara archivos ZIP por partes al superar 24 MB acumulados. Tres fallos detienen el proceso. El lote depende de la pestaña y de los límites por IP.

El enlace usa un código aleatorio de 192 bits en el fragmento de /verificar. Se consulta mediante POST /api/verify, con límite de solicitudes y sin sesión. Solo se devuelven iniciales, evento, organización, tipo, fecha, estado y huella. La comparación local usa Web Crypto y no transmite el archivo. El código es independiente del pase de asistencia y no permite descargar el PDF.

La Fase 10 podrá recuperar el PDF original mediante organización e identificador de emisión. Antes de encolar o reintentar deberá comprobar vigencia, inscripción, destinatario y cuenta de envío autorizada del organizador en esa organización. No hay envíos de certificados en la Fase 9.

## Asistencia

La migración aditiva `20261224010000_attendance` vincula AttendancePlan con el evento y AttendanceRevision con la inscripción mediante claves compuestas por organización. Los intervalos se almacenan en UTC y se presentan en la zona del evento. Cada plan admite hasta 100 bloques sin solapamiento. Los días se validan en la zona local. El plan tiene versión para rechazar solicitudes desactualizadas. La edición del evento no puede dejar sus bloques fuera del calendario.

La API `/api/organizations/:organizationId/attendance` requiere sesión, organización activa, lectura de organización y attendance:manage. La gestión del plan, las correcciones y la consulta del historial requieren además events:update y participants:read. El organizador recibe attendance:manage por defecto y conserva las restricciones de permisos explícitos. El operador puede marcar sin acceder a justificaciones ni al historial. El QR exige adicionalmente qr:scan. La verificación sin marca sigue disponible.

Las escrituras adquieren el bloqueo de la organización y comprueban de nuevo permisos, evento e inscripción confirmada. El escaneo valida la emisión dentro de la misma transacción. Se usa el reloj de la API. La revisión más reciente por inscripción y bloque determina la entrada y salida vigentes. La clave única incluye organización, inscripción, índice de bloque y revisión. Las rectificaciones exigen versión, justificación y horas dentro del intervalo sin anticipar el reloj. Cada revisión incluye actor, origen y fecha, con una referencia en AuditLog. Las anulaciones se agregan sin borrar filas.

El informe considera únicamente inscripciones confirmadas. La asistencia general divide participantes con alguna entrada por confirmados. En modalidad doble, una entrada sin salida cuenta como presente hasta registrar o corregir la salida. El avance individual se calcula por bloques completos de igual peso, incluidos los futuros en el denominador. El modo doble exige ambas marcas y no mide duración. El mínimo se compara sin redondear. Para certificados y correo se conservarán inscripción, organización, evento, plan, revisiones y resultado del cálculo. Antes de emitir se deberá volver a comprobar el estado del evento y la elegibilidad.

## Emisión y verificación QR

La migración aditiva `20261223220000_qr_passes` crea QrPass. Cada fila referencia una inscripción por organización e identificador. La inscripción determina el evento y el participante. El índice único de organización, inscripción y active admite una fila activa y múltiples revocadas con active NULL. El servidor confirma y emite en una misma transacción. Para rechazo y cancelación revoca dentro de la transacción de cambio de estado. La regeneración comprueba la versión vista por el operador antes de reemplazarla. El bloqueo de organización serializa las operaciones concurrentes.

El contenido del QR es el prefijo EF1- y un HMAC-SHA-256 en base64url calculado con la clave de servidor sobre organización, inscripción y un UUID aleatorio de emisión. El contenido no incluye datos personales legibles. MariaDB guarda la huella SHA-256 para buscar y validar, además de la referencia y fechas de emisión y revocación. Las respuestas privadas usan no-store. El identificador viaja en el cuerpo de POST y nunca en la URL. Los registros de auditoría omiten el código y las respuestas del participante.

Las rutas bajo `/api/organizations/:organizationId/qr` requieren sesión y organization:read. La emisión manual y descarga requieren además events:read, participants:read y qr:generate. La confirmación autorizada de la inscripción genera el código automáticamente sin devolverlo. La verificación y el selector de eventos exigen qr:scan. El operador de acreditación puede verificar sin descargar códigos. Un código de otra organización se trata igual que un identificador desconocido. El estado de otro evento solo se distingue dentro de la organización. El límite específico es de 150 solicitudes por IP y minuto en memoria, además del límite general de la API.

El navegador usa qrcode para PNG, fflate para el ZIP y jsQR para leer imágenes y vídeo localmente. La API valida el identificador y el estado actual del evento y de la inscripción. Solo devuelve el nombre para una verificación válida. El resultado desaparece tras diez segundos. Un escaneo no consume el código. La auditoría de verificación se refiere al evento, sin registrar movimientos de personas.

Los certificados seguirán vinculados a la inscripción. El envío futuro requiere una cuenta autorizada del organizador dentro de la misma organización.

## Inscripciones y participantes

La migración `20261223210000_registrations` deja las inscripciones deshabilitadas por defecto. El evento conserva su publicSlug único y selecciona un único formulario publicado. El servidor comprueba que pertenezca a la organización y evento antes de guardar la configuración y al recuperar su publicación más reciente. La ruta local `/inscripcion/:slug` utiliza GET y POST sobre `/api/portal/:slug` sin crear una sesión. No entrega el listado ni los contactos de participantes, credenciales de acceso, ubicación o borradores. El nombre y descripción del evento, organización, modalidad, fechas y contenido publicado se consideran visibles para quien reciba el enlace.

La API exige un origen permitido en escrituras y limita el portal a 15 envíos por IP y minuto por proceso. Las respuestas HTTP usan no-store. El servidor verifica versión, consentimiento, datos de contacto, tipos, opciones, preguntas obligatorias y claves desconocidas. Un envío de una versión anterior recibe HTTP 409. La inscripción conserva la referencia a FormVersion, respuestas por UUID de pregunta, fecha UTC, canal, texto de autorización y fecha de aceptación. En altas manuales el operador declara haber obtenido autorización.

La transacción de escritura comparte el bloqueo de organización con cambios de evento y publicaciones. Al adquirirlo revisa el estado, plazo, aforo y correo normalizado. El intervalo incluye la apertura y excluye el cierre y el fin del evento. Solo pendientes y confirmadas ocupan plazas. Las bajas se conservan y no se reactivan. Se impide reducir el aforo por debajo de las plazas ocupadas. El bloqueo serializa escrituras incluso entre eventos de una organización, un coste que debe medirse antes de aumentar el tráfico.

El panel privado usa `/api/organizations/:organizationId/registrations`. Se exige events:read junto con registrations:manage para configurar, participants:read para consultar y ambos permisos de participantes para editar, dar de alta o cambiar estados. La exportación está en la interfaz de gestión. Quien pueda leer respuestas puede copiarlas. El CSV usa UTF-8 con BOM, punto y coma, comillas escapadas y protección de celdas contra interpretación como fórmulas. No se registran las respuestas en AuditLog.

La clave compuesta de organización y UUID de inscripción queda disponible para futuras relaciones de asistencia, QR, certificados o comunicaciones. El UUID no autoriza la lectura de datos. Ninguno de esos módulos se activa aquí.

## Formularios por evento

La migración aditiva `20261223200000_forms` incorpora EventForm y FormVersion. Las claves externas compuestas incluyen organizationId desde la versión hasta el evento. La aplicación no cambia el evento de un formulario guardado. Se permiten varios formularios por evento. Los eventos finalizados o cancelados quedan en consulta.

Las rutas privadas bajo `/api/organizations/:organizationId/forms` exigen sesión, membresía activa, `events:read` y `forms:manage`. GET lista los formularios y eventos de la organización. POST crea un borrador. GET y PUT sobre `/:id` consultan y actualizan el borrador. POST en `/:id/publish` requiere confirmación y el número de revisión guardado. GET en `/:id/versions/:number` recupera la copia publicada.

El esquema Zod compartido por React y Express valida estructura, tipos, identificadores UUID, opciones, colores y tamaño. Las imágenes se decodifican en el servidor con límite de píxeles y se convierten a WebP sin conservar metadatos. Se reutiliza la imagen ya procesada si el borrador no la cambió. El orden corresponde al arreglo de elementos. Duplicar genera otro identificador.

En cada escritura se bloquea la organización y se comprueban de nuevo la membresía y los permisos. La revisión del borrador aumenta al editar. Una edición obsoleta o una segunda publicación de la misma revisión devuelve HTTP 409. La publicación copia la definición completa a una fila nueva, incrementa la versión y registra la acción en AuditLog en la misma transacción. La API no ofrece operaciones de edición o borrado de versiones.

La inscripción referencia FormVersion y valida las respuestas contra esa definición por identificador de pregunta. La vista previa del constructor sigue siendo local al navegador y no transmite respuestas.

## Eventos de una organización

La migración `20261223190000_event_details` amplía la tabla Event existente. Mantiene las claves, el organizador, el identificador público y las relaciones previas. La aplicación interpreta las horas en la zona de la organización al crear el evento, conserva esa zona al editar y almacena instantes UTC. La capacidad vacía representa aforo sin límite. MariaDB comprueba el orden de las fechas y que el aforo indicado sea positivo.

El router privado `/api/organizations/:organizationId/events` exige sesión y membresía activa con `events:read`. El listado GET acepta q, status, mode y page en páginas de 20. La agenda usa upcoming=true para los tres próximos publicados. GET /:id devuelve el detalle. Las consultas y escrituras incluyen la organización aunque el usuario pertenezca a varias.

POST crea borradores con `events:create`. PUT /:id modifica datos con `events:update`. Los POST sobre /:id/publish y /:id/complete requieren ese mismo permiso. Solo se publica un borrador con ubicación y fechas cuyo fin aún no pasó. La finalización es manual una vez iniciado el evento publicado. POST /:id/cancel requiere `events:archive` y admite borradores o publicados. Cada transición exige confirmación explícita. Finalizados y cancelados quedan en consulta.

Cada escritura bloquea la fila de organización, vuelve a verificar permisos y registra actor, organización, acción e identificador del evento en AuditLog dentro de la misma transacción. No se copian enlaces de acceso ni descripciones a la auditoría.

## MariaDB Community 11.4 LTS

El servicio independiente MariaDBEventFlow114 usa TCP en 127.0.0.1:3307. La API lee apps/api/.env. Los comandos de pruebas leen .env.testing y los de migración .env.migration en ese directorio. La sombra es exclusiva de Prisma. El archivo .env.3307 queda como antecedente local del ensayo y no se carga.

Las cuentas eventflow_app y eventflow_test tienen solo SELECT, INSERT, UPDATE y DELETE sobre su propia base de EventFlow. eventflow_migrate añade CREATE, DROP, ALTER, INDEX y REFERENCES en las tres bases. Tras la revocación, PUBLIC no concede acceso a test ni a bases con prefijo test_. Las tres cuentas tienen USAGE global sin privilegios administrativos.

## Reversión con escrituras posteriores

1. Detener únicamente los escritores de EventFlow y mantener el servicio en mantenimiento. Conservar la instancia de 3307 y obtener un volcado consistente por base, incluidos los cambios desde el corte. Registrar conteos, huellas, migraciones y fecha UTC. Resguardar también las claves actuales. Si falla la exportación, preservar el destino y escalar la recuperación sin sobrescribirlo.
2. Restaurar en bases vacías de otra instancia 11.4 limpia y autorizada. Excluir mysql y recrear permisos. Si solo hay una copia anterior, recuperar las operaciones posteriores desde registros disponibles y cotejarlas por clave, incluidas bajas, cambios de permisos y revocaciones. La auditoría de aplicación por sí sola no permite reconstruir todas las escrituras. Si faltan operaciones, mantener la pausa y comunicar la brecha.
3. Comparar filas, referencias, migraciones y permisos. Probar autenticación y sesiones antes de reconectar. Preferir la recuperación en 11.4 dado el daño Aria en 3306. Reutilizar la configuración previa solo con autorización, tras verificar que el servidor anterior arranca, es compatible y contiene todos los cambios posteriores. Cambiar solo el archivo de conexión perdería visibilidad sobre las escrituras nuevas.
4. Redirigir a un único destino validado, comprobar la API y reabrir escrituras. Conservar las copias y los dos entornos originales.

## Componentes

```mermaid
flowchart LR
  Browser[React + Vite] -->|/api mediante proxy| API[Express API]
  API -->|Prisma, mysql| DB[(MariaDB 11.4 LTS / 3307)]
  API -->|OAuth OIDC de identidad| Google[Google]
  API -->|alternativa futura| SMTP[SMTP seguro]
```

El monorepo usa npm workspaces: `apps/web` contiene el cliente, `apps/api` la API y `packages/shared` queda reservado para contratos compartidos. El almacenamiento local no se confirma en Git.

## Interfaz de Fase 2

React Router organiza rutas públicas y administrativas; `navigation.ts` centraliza enlaces, etiquetas y búsqueda. `AppShell` aporta navegación adaptable, menús y migas. Los componentes en `ui/` comparten estilos mediante variables CSS y el tema se guarda en almacenamiento local del navegador. El dashboard usa estados pendientes en vez de estadísticas inventadas.

Actualización: las rutas administrativas existentes exigen sesión y las rutas de organización consultan la membresía en el servidor. El diseño visual por sí solo no autoriza recursos futuros.

## Flujo de estado

La web solicita `GET /api/health`; Vite redirige `/api` a Express en desarrollo. Express consulta MariaDB con Prisma. El endpoint devuelve `200` solo si la consulta funciona; devuelve `503` si no funciona. De este modo la interfaz no presenta una conexión ficticia.

## Datos iniciales y relaciones

```mermaid
erDiagram
  User ||--o{ AuthIdentity : vincula
  User ||--o{ Session : posee
  User ||--o{ OrganizationMember : integra
  Organization ||--o{ OrganizationMember : contiene
  Organization ||--o{ EmailAccount : autoriza
  User ||--o{ EmailAccount : administra
  Organization ||--o{ Event : organiza
  User ||--o{ Event : responsable
  EmailAccount ||--o{ Event : remitente_autorizado
```

El esquema Prisma de Fase 1 contiene las entidades mínimas: `User`, `AuthIdentity`, `Organization`, `OrganizationMember`, `Session`, `EmailAccount` y `Event`. Toda entidad de negocio futura llevará `organizationId` y los repositorios lo tomarán del contexto autenticado, nunca de una URL sin validar. La ampliación planificada incluye roles/permisos granulares, formularios/versiones/respuestas, participantes/inscripciones/QR, acreditaciones/asistencias, certificados, plantillas/colas/historial de correo, archivos, consentimientos y auditoría. El entorno de desarrollo usa una base `eventflow_qr_shadow` exclusiva para que Prisma calcule migraciones sin dar permisos globales a la cuenta de aplicación; nunca debe contener datos reales.

Las restricciones actuales incluyen correo de usuario único, slug organizacional/público único, identidad OAuth por proveedor/cuenta única, pertenencia única por organización/usuario, sesión por hash de token y remitente único dentro de una organización. Se declaran índices para las rutas de consulta esperadas y relaciones con borrado/retención explícitos.

## Autenticación y correo (diseño aprobado para fases futuras)

Avance de Fase 3.1: `security/tokens.ts` y `security/validation.ts` se utilizan en los endpoints de registro e inicio de sesión; el token de sesión aleatorio se almacena como hash y se comprueba contra sesiones activas. El navegador recibe una cookie HttpOnly SameSite=Strict y los POST comprueban Origin. La migración `20261210150000_auth_foundations` está aplicada en desarrollo y en la base de pruebas independiente.

En 3.2 el middleware central valida sesión, expiración y estado del usuario. La renovación explícita reemplaza el hash mediante una actualización condicional; conserva solo el hash inmediatamente anterior para detectar reutilización y revocar la sesión. No se emplea un refresh token independiente. Las operaciones de revocación están limitadas al usuario autenticado, los POST comprueban Origin y en producción se requieren orígenes HTTPS. `AuthThrottle` mantiene contadores de intentos por hash de correo; la limitación por IP sigue en memoria. La API de seguridad registra eventos sin contraseñas ni tokens. Las rutas de negocio futuras requieren autorización adicional por organización.

En 3.3 `organizationScope` verifica membresía, estado y permiso desde MariaDB para cada ruta de organización. La creación de organización, propietario y auditoría usa una transacción; edición, logo y archivo comprueban la membresía en la operación de escritura. El identificador activo es una preferencia por pestaña, no una prueba de autorización. Las imágenes se limitan y recodifican con Sharp. Eventos, participantes y correo aún no tienen rutas protegidas por este mecanismo y deben integrarlo antes de usarse.

En 3.4 los permisos explícitos se guardan en la membresía y se intersectan con el máximo del rol; un colaborador sin concesiones no recibe permisos implícitos. Las invitaciones guardan solo el hash de un token aleatorio, se aceptan una vez y requieren identidad verificada y correo coincidente. El código local se muestra una vez y la creación se desactiva en producción mientras no exista entrega segura. Los cambios de membresía y la transferencia bloquean la fila de organización y revalidan al actor dentro de la transacción. La transferencia exige contraseña y confirmación; su limitación adicional por IP es en memoria.

La autorización global se guarda en `User.isSuperAdmin`, separada de cualquier membresía y por defecto desactivada. `/api/platform` comprueba sesión, estado y rol directamente en MariaDB en cada solicitud; las rutas globales son una excepción explícita y restringida para la supervisión de la plataforma. Los listados están paginados y no devuelven hashes ni tokens. Los cambios de estado y de configuración generan auditoría; suspender un usuario revoca sus sesiones y está bloqueado para propietarios y superadministradores. La transferencia y la suspensión adquieren bloqueos coordinados sobre el usuario y la organización. `PlatformSetting` controla el registro público. La asignación de superadministrador requiere una operación administrativa fuera de la aplicación.

El acceso tradicional usa contraseña hasheada y sesiones revocables. Google se vincula mediante OAuth 2.0/OIDC, separando autenticación de autorización de correo. La futura autorización de envío se almacenará en `EmailAccount`, vinculada al usuario propietario y a su organización. Los tokens OAuth de envío y la configuración SMTP se cifrarán antes de persistirlos; el navegador nunca los recibe.

En 3.6 `openid-client` realiza el intercambio de código con PKCE y valida state, nonce, issuer, audience, caducidad y firma del ID token. Se persiste el `sub` de Google; no se vinculan cuentas por correo. El acceso crea la misma sesión revocable que la autenticación local. Las operaciones de vinculación y desvinculación exigen una sesión de menos de cinco minutos y no se permite retirar el último método disponible. Los modelos y registros compartidos de otros proveedores se conservan, pero no habilitan acceso.

El estado temporal, PKCE y las confirmaciones de registro se conservan solo en memoria, con caducidad y una cookie HttpOnly vinculada al navegador. Un reinicio interrumpe el flujo y esta implementación no comparte estado entre instancias. Google debe afirmar `email_verified`; si el correo no es Gmail ni Workspace, requiere confirmación propia en el mismo navegador. No se almacenan tokens de acceso ni actualización del proveedor. La vinculación y el acceso a una cuenta existente se verificaron con Google real; el registro nuevo se probó con proveedor simulado.

En 3.5 los enlaces de verificación y recuperación contienen un token aleatorio en el fragmento de URL; el cliente lo retira de la barra y lo envía por POST. MariaDB conserva únicamente su hash, vencimiento y estado de uso. Las transacciones serializan cambios de usuario, invalidan tokens anteriores y revocan sesiones al restablecer contraseña o confirmar un cambio de correo. Los límites por solicitud y destinatario persisten en `AuthThrottle`. `TransactionalMail` registra metadatos sin contenido; Nodemailer admite un buzón local en memoria y SMTP institucional con TLS. El buzón HTTP exige desarrollo, activación explícita y conexión local. Los reintentos son acotados y ocurren en el proceso, sin cola duradera; SMTP real no está verificado.

Para envío automático, una cola persistente futura usará exclusivamente el `EmailAccount` seleccionado y autorizado para el evento. Si expira o se revoca, sus trabajos se pausarán para reconexión. Google usará solo `gmail.send`; Microsoft solo el permiso delegado `Mail.Send`; SMTP es opcional. No se suplantarán remitentes ni se accederá a los buzones.

## Seguridad y escalabilidad

Los secretos se inyectan por entorno; `.env` está ignorado. La API aplica Helmet, CORS con lista explícita, límites de peticiones/cuerpo y errores sin detalles internos. Los siguientes controles se implementarán junto a los módulos que los necesiten: RBAC granular, CSRF para autenticación basada en cookies, auditoría, cifrado con rotación, cargas de archivo restringidas, trabajos persistentes y observabilidad. No se afirma cumplimiento legal; el manejo de consentimiento y retención se validará conforme a los requisitos aplicables, incluida la Ley 1581 de 2012.
