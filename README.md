# EventFlow QR

## Estadísticas y reportes locales

1. Abre el [dashboard](http://localhost:5173/app/dashboard) con tu organización activa. Las tarjetas usan registros de MariaDB. Elige un indicador en el gráfico para ver sus valores diarios.
2. En [Reportes y estadísticas](http://localhost:5173/app/reportes), selecciona un evento y opcionalmente otro para comparar. Las fechas incluyen ambos extremos y filtran el día de inicio del evento en Bogotá. El estado corresponde al evento. La actividad de esos eventos se muestra en sus fechas reales, incluso antes del inicio.
3. Consulta confirmaciones, aforo y participación. Abre una pregunta para consultar cuántas personas respondieron y la distribución de opciones. Las respuestas libres individuales requieren la exportación autorizada.
4. Selecciona inscripciones, participantes, asistencia, certificados, comunicaciones o formularios y descarga Excel, CSV o PDF. Los filtros se aplican de nuevo al descargar. El reporte refleja el estado actual en ese momento. Protege los archivos con datos personales.
5. Pulsa **Actualizar** para consultar cambios o **Limpiar filtros** para recuperar el conjunto completo. El guion indica que falta un denominador. El buzón local se presenta por separado de los mensajes aceptados por un proveedor.

La Fase 10 se completó funcionalmente con la cuenta restringida de Gmail. La revocación pausó el trabajo de prueba y la nueva autorización permitió reintentar ese mismo trabajo. No repitas el ensayo de cinco mensajes para consultar estadísticas.

## 10.1 · Prueba de recepción real en Gmail

Una vez autorizado Gmail, en [Cuentas conectadas](http://localhost:5173/app/correos/cuentas) pulsa una vez **Probar cinco mensajes en mi Gmail**. Este asistente sustituye los pasos manuales 7 y 8. Usa una cuenta con permisos de creación, publicación, inscripciones, QR, certificación, comunicaciones e historial. Mantén la página abierta mientras se crean los datos y se consulta la cola. Si se interrumpe, revisa el historial antes de repetir. Cada ejecución crea un evento local diferente, un formulario, una inscripción de aforo único y un certificado marcado sin validez. No elimina los registros.

Si el perfil figura sin verificar, utiliza **Reenviar verificación** en [Perfil](http://localhost:5173/app/perfil) y completa el enlace en el [buzón de desarrollo](http://localhost:5173/buzon-local) cuando esté habilitado en un equipo de confianza. Ese buzón en memoria requiere MAIL_TRANSPORT=local y LOCAL_MAILBOX_ENABLED=1. Desactívalo al terminar. Este paso local por sí solo no prueba el control de Gmail.

Para aislar la revocación usa un proyecto de Google Cloud exclusivo de envío. [Google indica que revocar afecta a todos los clientes del proyecto](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke). Conserva el cliente de inicio de sesión y su retorno sin cambios.

1. En [Google Cloud](https://console.cloud.google.com/projectcreate) crea **EventFlow QR Correo Pruebas**. Selecciónalo al abrir [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) y pulsa **Habilitar**.
2. En [Google Auth Platform](https://console.cloud.google.com/auth/overview) inicia la configuración. Usa **EventFlow QR Correo**, tu correo de soporte, público **Externo**, tu correo de contacto y acepta las condiciones tras revisarlas. Mantén el estado **Pruebas**. En **Público → Usuarios de prueba** añade la dirección Gmail que controlas.
3. En **Acceso a datos → Agregar o quitar permisos** selecciona identidad OpenID, dirección de correo y `https://www.googleapis.com/auth/gmail.send`. No selecciones lectura ni administración del buzón. Consulta los [permisos de Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes).
4. En **Clientes → Crear cliente → Aplicación web** usa **EventFlow QR envío local**. Deja vacíos los orígenes JavaScript. Añade en URI de redirección autorizados únicamente `http://localhost:5173/app/correos/cuentas` sin barra final. Guarda ID y secreto en el archivo ignorado apps/api/.env mediante GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET. No uses variables VITE ni compartas el archivo.
5. Configura EVENT_GMAIL_TEST_ADDRESS con ese mismo Gmail y EVENT_GMAIL_TEST_ONLY=1 solo en desarrollo. Conserva EVENT_MAIL_MODE=local y MAIL_REAL_SEND_ENABLED=0. El modo de prueba autoriza envíos reales de eventos de prueba exclusivamente entre la misma cuenta Gmail. Reinicia únicamente la API. Las pruebas automáticas fuerzan la desactivación del modo real.
6. En [Cuentas conectadas](http://localhost:5173/app/correos/cuentas), con cuenta EventFlow verificada, desconecta el buzón local si usa esa dirección. Antes revisa los pendientes, porque convertir la misma dirección a externa cancela la cola anterior y retira las asignaciones del remitente. Pulsa **Autorizar Gmail**, elige el usuario de prueba y autoriza el envío. No compartas la URL de retorno.
7. Crea un evento publicado llamado **[PRUEBA GMAIL] Recepción** con fechas futuras, formulario publicado e inscripciones abiertas. Usa solo datos ficticios. Selecciona el remitente en Comunicaciones, guarda y pulsa **Enviar prueba a mi cuenta**. Verifica en Gmail el remitente y destinatario reales, asunto y contenido. Comprueba el historial, incluyendo spam si procede. La aceptación de Google no acredita recepción.
8. Activa recepción, confirmación, QR y certificado. Inscribe un participante ficticio con esa misma dirección, confirma su inscripción y verifica el PNG. Emite un certificado de prueba para un participante elegible y abre el PDF recibido. Comprueba la personalización y el historial. Cada transmisión solicita acceso mediante el token de renovación.
9. Solo en el proyecto separado, revoca el acceso de **EventFlow QR Correo** en [Conexiones de Google](https://myaccount.google.com/connections). Comprueba que otra prueba se pausa y pide autorización. Vuelve a vincular y reintenta una sola vez. Al terminar desactiva EVENT_GMAIL_TEST_ONLY y reinicia la API. Revisa trabajos pausados antes de cualquier cambio de transporte.

## Comunicaciones del evento en local

1. Inicia la API y la web con `npm run dev`. Entra con el organizador y elige su organización. En [Cuentas conectadas](http://localhost:5173/app/correos/cuentas) pulsa **Conectar buzón local**.
2. En [Comunicaciones](http://localhost:5173/app/correos) selecciona evento y remitente, guarda y envía una prueba a tu cuenta. El proceso de la API continúa aunque cierres la pestaña.
3. En [Plantillas](http://localhost:5173/app/correos/plantillas) prueba un asunto como «Hola {{nombre}}», personaliza contenido, imagen, enlace, botón y colores. Guarda y prueba la versión guardada. Si la plantilla tiene trabajos pendientes, duplica antes de editar.
4. Activa y guarda cada regla deseada por evento antes de confirmar una inscripción o emitir un certificado. Para participantes anteriores usa los reenvíos. Filtra y selecciona destinatarios para programar lotes. Las promociones requieren consentimiento específico y permiten la baja.
5. En [Historial](http://localhost:5173/app/correos/historial) selecciona el evento y descarga el archivo .eml del buzón local. Comprueba destinatario, personalización y adjuntos en un lector de correo. Protege estas descargas como datos personales. «Aceptado» solo acredita la aceptación del proveedor.

### Preparación externa pendiente de autorización

Conserva `EVENT_MAIL_MODE=local` y `MAIL_REAL_SEND_ENABLED=0` durante las pruebas. Los mensajes de eventos nunca utilizan el remitente general de recuperación de cuentas. Guarda los secretos únicamente en apps/api/.env ignorado. Conserva la clave existente `TOKEN_ENCRYPTION_KEY` de 32 bytes en base64 y respáldala de forma segura.

- Gmail. En Google Cloud habilita Gmail API, configura la pantalla de consentimiento y añade el organizador como usuario de prueba. Crea un [cliente OAuth web independiente](https://developers.google.com/identity/protocols/oauth2/web-server) con retorno exacto `http://localhost:5173/app/correos/cuentas` si ese es el origen de PUBLIC_APP_URL. Define GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET sin cambiar GOOGLE_CLIENT_ID ni el inicio de sesión. Autoriza identidad, correo y [gmail.send](https://developers.google.com/workspace/gmail/api/auth/scopes) desde Cuentas conectadas con una cuenta de EventFlow verificada. Para retirar el consentimiento también en Google, revoca allí el acceso del cliente de envío.
- SMTP. Define EVENT_SMTP_HOSTS con los nombres exactos de servidores de confianza separados por comas. Usa el correo verificado como usuario y la contraseña de aplicación del proveedor en la pantalla de conexión. Admite TLS en 465 o STARTTLS obligatorio en 587.
- Antes de habilitar salidas revisa pendientes, permisos, límites y consentimiento. Desconecta primero el buzón local si coincide la dirección. Solo tras autorización expresa configura EVENT_MAIL_MODE=external y MAIL_REAL_SEND_ENABLED=1, revisa también el transporte de cuentas que comparte el interruptor, reinicia la API y selecciona el remitente por evento. Verifica con una prueba dirigida a tu propia cuenta antes de activar reglas. Fuera de localhost exige HTTPS.

## Certificados en local

1. En [Plantillas](http://localhost:5173/app/certificados/plantillas) elige el formato y la orientación o escribe las dimensiones en milímetros. Elige un evento para disponer de sus preguntas publicadas. Mueve las capas arrastrándolas, redimensiónalas con la esquina o ajusta sus porcentajes. Usa «Atrás» y «Adelante» para el orden de superposición.
2. Inserta texto, fondo, logotipo, firma o imagen. Se admiten PNG, JPEG y WebP estáticos. Cada archivo debe ocupar hasta 2,2 MB y la plantilla codificada debe caber en 3,9 MB. El fondo cubre el área de diseño. Reserva 24 mm inferiores para la identificación y el QR automático.
3. Mantén `{{nombre}}` en una capa de texto. Combina texto fijo y variables como `{{evento}}`, `{{identificacion}}`, `{{organizacion}}`, `{{tipo}}`, `{{fecha}}`, `{{expedicion}}`, `{{horas}}`, `{{asistencia}}` y `{{codigo}}`. Las respuestas personalizadas se insertan desde el selector. Los campos ausentes en la versión de inscripción quedan vacíos. Revisa las muestras antes de emitir. Guarda para crear una versión o duplica para abrir una serie independiente.
4. En [Certificados emitidos](http://localhost:5173/app/certificados/emitidos) selecciona evento, tipo, versión de plantilla, mínimo y horas. Guarda los criterios para ver los participantes. El porcentaje inicial se toma del plan de asistencia o se propone 80% si falta. Cada tipo guarda su propio umbral. Para asistencia el mínimo es 1%. Los demás tipos permiten 0%. Ponentes y organizadores necesitan inscripción confirmada y selección del destinatario.
5. Usa **Vista previa** para revisar el PDF personalizado sin emitir. Elige **Emitir** o selecciona varias personas y pulsa **Emitir elegibles**. El lote omite no elegibles y registros con historial, incluidos revocados. Las excepciones se tramitan una a una y exigen justificación. Conserva la pestaña abierta mientras se procesa el lote.
6. Descarga el PDF desde el historial o selecciona vigentes para el ZIP. Revocar requiere un motivo. Reexpedir genera otro código. Para consultar el estado, abre el enlace del PDF o usa [Verificación](http://localhost:5173/verificar). Compara el archivo original en el navegador para detectar cambios. El enlace local requiere acceso al mismo servidor, y localhost solo funciona desde el equipo que ejecuta la aplicación.

Los PDF y las imágenes de firma son privados. Protege también las descargas y los volcados de MariaDB. Las firmas son imágenes. El sistema comprueba la emisión y la integridad del archivo mediante su huella SHA-256. No aplica firma digital con certificado criptográfico.

La prueba de Chrome de certificados requiere `pdftoppm` (Poppler) en PATH para renderizar y leer el QR del documento generado. La aplicación funciona sin Poppler.

## Asistencia en local

1. Abre [Asistencias](http://localhost:5173/app/asistencias) con una cuenta organizadora. Selecciona un evento con inscripciones confirmadas y fechas que incluyan la hora actual para probar marcas en vivo.
2. Elige registro único, entrada y salida, días o sesiones. Introduce horarios en la zona del evento, con un bloque por día o por sesión, ordenados y sin solapamientos. El cierre es exclusivo. Guarda el mínimo requerido (1–100%). Tras la primera marca se conservan la modalidad y los bloques. Puedes ajustar el mínimo.
3. Abre o recarga el [escáner](http://localhost:5173/app/escaner) con permiso de escaneo y asistencia. Elige evento y acción. «Solo verificar» conserva el comportamiento anterior. Selecciona el bloque o la entrada/salida antes de presentar el QR. Un segundo intento de la misma marca debe indicar que ya se registró.
4. El panel se actualiza cada 20 segundos mientras está visible. Busca por nombre o referencia, elige el bloque y filtra los resultados. El CSV incluye todos los bloques de los participantes filtrados. Custodia las exportaciones como datos personales.
5. Para registrar a mano usa la acción de la fila. Para rectificar o añadir una hora pasada, abre **Corregir registro**, indica horas y justificación. Vaciar ambas horas anula la marca conservando versiones. Consulta **Historial del bloque**. La elegibilidad es un indicador. La emisión queda para la Fase 9.

## Códigos QR en local

1. En [Participantes](http://localhost:5173/app/participantes), selecciona un evento publicado y vigente. Confirma una inscripción pendiente y vuelve a abrir la ficha para ver el código y descargar su PNG.
2. Para las confirmaciones anteriores a esta fase, pulsa **Generar QR faltantes**. El proceso omite códigos revocados. En una ficha sin código activo puedes emitir uno nuevo expresamente.
3. **Descargar ZIP de QR** incluye los códigos activos de todo el evento, incluso al aplicar filtros. El nombre de cada PNG contiene la referencia de inscripción. Guarda estos archivos en privado. Quien tenga una copia puede presentarla.
4. En [Escáner QR](http://localhost:5173/app/escaner), selecciona el evento y carga un PNG, introduce su identificador completo o pulsa **Iniciar cámara**. Autoriza la cámara en el navegador y elige el dispositivo si hay varios. La opción automática prefiere la cámara trasera. Retira el código antes de presentar el siguiente. Las alertas sonoras son opcionales.
5. Para probar la invalidación, descarga un PNG y pulsa **Regenerar QR**. El PNG anterior debe figurar como revocado. Cancelar o rechazar la inscripción también invalida su código. Repetir la verificación no marca asistencia.

El escáner requiere sesión y conexión a la API. La cámara requiere permiso y un contexto seguro, como localhost en el mismo equipo o HTTPS. La dirección localhost del computador no da acceso desde otro dispositivo. Este proyecto sigue siendo exclusivamente local.

En una instalación nueva configura `QR_SIGNING_KEY` en el archivo ignorado `apps/api/.env` con 32 bytes aleatorios representados por 64 caracteres hexadecimales. Conserva una copia segura separada de la base. No sustituyas una clave existente sin planificar la reemisión. Perderla impide volver a descargar los mismos códigos. El cambio de clave por sí solo no revoca los ya emitidos.

## Inscripciones y participantes

1. Publica un evento cuya fecha de fin esté en el futuro. Publica al menos una versión de un formulario de ese evento.
2. En [Inscripciones](http://localhost:5173/app/inscripciones) selecciona el evento y el formulario. Configura las fechas en la zona del evento o deja los campos vacíos. Activa **Habilitar inscripciones** y guarda.
3. Copia el enlace y ábrelo en una ventana de incógnito del mismo equipo. El enlace de localhost funciona en el equipo de desarrollo. El título, la descripción y el contenido publicado del formulario serán visibles sin cuenta. Evita poner allí datos privados o enlaces de acceso a reuniones.
4. Usa datos ficticios, acepta el tratamiento de datos y envía el formulario. Guarda la referencia que aparece con el mensaje de confirmación.
5. Abre [Participantes](http://localhost:5173/app/participantes), elige el evento y pulsa **Actualizar** para consultar nuevas altas. Selecciona una fila para revisar respuestas, editar o cambiar el estado. El CSV contiene la selección filtrada y puede incluir información personal. Guárdalo en una ubicación privada.

Cada alta requiere nombre y correo de contacto además de las preguntas del formulario. Se admite una inscripción activa por correo de forma predeterminada. El registro manual sigue las mismas reglas de apertura y aforo. Pendientes y confirmadas ocupan cupo. Rechazar o cancelar libera el cupo y conserva el registro en consulta.

## Formularios personalizados en local

1. En [Formularios](http://localhost:5173/app/formularios) selecciona un evento en borrador o publicado. También puedes abrir **Formularios del evento** desde su detalle.
2. Pulsa **Crear formulario**. Personaliza el título, las instrucciones, los mensajes, los colores y las imágenes. Se admite el logotipo de la organización o uno específico del formulario.
3. Elige el tipo y pulsa **Añadir elemento**. Para las selecciones escribe una opción por línea. Usa las flechas para ordenar, el icono de copia para duplicar y la papelera para quitar un elemento del borrador.
4. **Vista previa** permite probar la validación y el mensaje de confirmación sin enviar ni almacenar respuestas. Guarda el borrador antes de salir o recargar. El guardado es manual.
5. Pulsa **Publicar versión** y confirma. El historial permite revisar cada diseño anterior. Si el formulario está habilitado en el portal, la nueva versión se utilizará en las próximas inscripciones.

Se necesitan los permisos `events:read` y `forms:manage`. Se admiten hasta 100 elementos y 50 opciones por pregunta. Usa imágenes PNG, JPEG o WebP de hasta 295 KB cada una. El formulario completo codificado tiene un límite de 410 KB.

**Motor oficial local** — MariaDB Community 11.4 LTS (11.4.14) en 127.0.0.1:3307. XAMPP se conserva como origen histórico. Consulta el [procedimiento de reversión](ARCHITECTURE.md#reversión-con-escrituras-posteriores).

Plataforma web SaaS multi-organización para crear eventos, recibir inscripciones, controlar acreditaciones mediante QR, emitir certificados y enviar comunicaciones desde la cuenta autorizada del organizador.

**Gestión local de eventos.** Ejecuta `npm run dev` tras aplicar las migraciones con `npm run prisma:deploy`. Abre [Eventos](http://localhost:5173/app/eventos), inicia sesión y selecciona una organización. Crea un borrador, revisa la zona horaria y guarda. Desde el detalle puedes editar, publicar, finalizar o cancelar según tus permisos. Busca por nombre o ubicación y filtra por modalidad y estado. Publicar cambia el estado interno y permite mostrar el evento en la agenda del equipo. No despliega una página pública ni envía correos.

**Fase 3 en curso:** registro, verificación de correo, recuperación de contraseña y gestión de organizaciones y colaboradores están disponibles para pruebas locales. La subfase 3.6 está cerrada con el alcance actualizado: los métodos de acceso son correo y contraseña o Google. Los envíos SMTP reales no se han verificado; no uses datos reales ni expongas esta versión a internet.

**Auditoría 3.7 parcial:** se detectó corrupción Aria en tablas de sistema de la instalación histórica de XAMPP. Las bases de EventFlow superaron una comprobación de tablas, pero el problema de sistema sigue sin reparar. Consulta [SECURITY_AUDIT_FASE3.md](SECURITY_AUDIT_FASE3.md) antes de usar o modificar la instalación.

En **Perfil → Seguridad y sesiones** puedes consultar sesiones activas, renovar la actual, revocar una sesión, cerrar las demás o cerrar todas y revisar actividad. La renovación es explícita y cambia el token; reutilizar el token inmediatamente anterior revoca la sesión. Los inicios de sesión están sujetos a límites persistentes por cuenta y por IP en memoria. En producción se requiere HTTPS para los orígenes CORS y la cookie es Secure. La autorización por organización cubre solo las rutas de organizaciones implementadas.

Al iniciar sesión sin membresías activas, crea una organización con nombre e identificador único. El selector superior permite crear otra, cambiar la activa o editarla. Cada pestaña mantiene su selección por separado; el servidor valida cada acceso. En configuración puedes cargar un PNG, JPEG o WebP de hasta 300 KB después de crearla, y el propietario puede archivarla. El correo de contacto no es un remitente autorizado.

La sección **Usuarios y colaboradores** permite administrar membresías e invitaciones. La aceptación exige iniciar sesión con la cuenta destinataria verificada. En el entorno local, las invitaciones aparecen en el buzón de pruebas sin enviar correos reales. Los permisos de eventos y envíos son reservas para módulos futuros, no habilitan esas funciones.

El rol global de superadministrador es independiente de las membresías: permite supervisar organizaciones, suspender o reactivar usuarios y organizaciones, controlar el registro público y consultar la auditoría global. El servidor impide suspender una cuenta propietaria o superadministradora; al suspender otra cuenta revoca sus sesiones. El registro y las invitaciones nunca conceden este rol. Su asignación inicial es una operación administrativa explícita sobre la base de datos, sin interfaz pública para conceder privilegios. El acceso global requiere una sesión válida y se valida de nuevo en el servidor. Antes de usarlo fuera del entorno local se requieren controles de aprovisionamiento y autenticación reforzada adecuados.

## Tecnologías

- React, TypeScript, Vite y Tailwind CSS.
- Node.js, Express, Zod, Helmet, CORS y rate limiting.
- MariaDB Community 11.4 LTS y Prisma (`mysql`).
- Vitest y Supertest; ESLint y Prettier.

## Requisitos locales

- Node.js 22.12 a menor que 27 y npm 10 o superior.
- Servicio MariaDBEventFlow114 en `127.0.0.1:3307`.
- Git.

## Instalación y configuración

1. Instala las dependencias desde la raíz:

   ```bash
   npm install
   ```

2. Copia `apps/api/.env.example` como `apps/api/.env` y sustituye los marcadores por secretos locales. No subas ese archivo.

3. Comprueba el servicio independiente MariaDBEventFlow114 y crea las bases eventflow_qr, eventflow_qr_test y eventflow_qr_shadow con utf8mb4 y utf8mb4_unicode_ci. Usa los permisos de [Arquitectura](ARCHITECTURE.md).
4. Copia apps/api/.env.testing.example y apps/api/.env.migration.example quitando el sufijo .example. Sustituye los marcadores por contraseñas codificadas para URL. Reserva .env para eventflow_app y las claves de aplicación. Usa una terminal sin DATABASE_URL heredada.
5. Genera Prisma y aplica migraciones versionadas:

   ```bash
   npm run prisma:generate
   npm run prisma:status
   npm run prisma:deploy
   ```

   Aplica deploy solo con migraciones pendientes aprobadas. El comando prisma:migrate usa una sombra desechable para desarrollo.

## Ejecución

```bash
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:3000`
- Estado: `http://localhost:3000/api/health`
- Administración local mediante el cliente de MariaDB por TCP en 3307.

El endpoint `GET /api/health` está disponible directamente y mediante el proxy de Vite. Si MariaDB no responde, devuelve `503`.

Abre `http://localhost:5173/`, selecciona «Crear una cuenta», registra nombre, correo y contraseña de al menos 12 caracteres, y acepta las casillas. La verificación y recuperación requieren configurar un transporte. El buscador de navegación admite `Ctrl+K` (o `⌘+K`), `Enter` y `Escape`; el selector de tema se conserva en el navegador.

### Comprobación local controlada de colaboradores

El siguiente recorrido modifica exclusivamente `eventflow_qr_test`. Comprueba que MariaDB está activa y que los puertos 3000 y 5173 están libres. En PowerShell, desde la raíz del proyecto, prepara la URL de pruebas a partir de tu configuración local, sin mostrarla, y arranca la aplicación en esa misma terminal:

```powershell
$linea = Get-Content -LiteralPath 'apps/api/.env.testing' | Where-Object { $_ -match '^EVENTFLOW_TEST_DATABASE_URL=' }
$env:DATABASE_URL = ($linea -split '=', 2)[1].Trim('"')
if (([Uri]$env:DATABASE_URL).Port -ne 3307 -or ([Uri]$env:DATABASE_URL).AbsolutePath -ne '/eventflow_qr_test') { throw 'Destino incorrecto' }
$env:MAIL_TRANSPORT = 'local'
$env:LOCAL_MAILBOX_ENABLED = '1'
$env:PUBLIC_APP_URL = 'http://localhost:5173'
npm.cmd run dev
```

1. En Chrome abre `http://localhost:5173`, registra una cuenta ficticia única como `propietario-prueba@example.test` y acepta los consentimientos. Abre **Buzón local de pruebas**, busca el mensaje dirigido a esa cuenta, abre su enlace y pulsa **Verificar correo**. Inicia sesión y crea una organización de prueba.
2. En una ventana de incógnito registra otra dirección ficticia única, por ejemplo `colaborador-prueba@example.test`. Abre `http://localhost:5173/buzon-local`, busca su mensaje de verificación, abre el enlace y confírmalo. Inicia sesión con esa cuenta.
3. En la ventana del propietario abre **Usuarios y colaboradores**, indica el correo ficticio, selecciona **Colaborador**, marca `organization:read` y crea la invitación.
4. En la ventana del colaborador abre el buzón local, busca su invitación, abre el enlace y acéptala. La cuenta debe entrar al espacio de la organización. El buzón solo muestra mensajes en memoria; no se envía ningún correo real.
5. En **Perfil → Seguridad y sesiones** comprueba el estado del correo. Para probar recuperación, cierra sesión, selecciona **¿Olvidaste tu contraseña?**, solicita el enlace, ábrelo desde el buzón local y establece una nueva contraseña. Inicia sesión con la nueva contraseña.
6. Como propietario, usa el editor de permisos o los botones de suspensión y reactivación. **Retirar** quita la membresía, pero conserva la cuenta. La actividad aparece al final de la página si el actor tiene permiso de auditoría.

Usa únicamente cuentas ficticias en este recorrido. El buzón local requiere desarrollo y las dos variables indicadas; sus mensajes se pierden al reiniciar el servidor y dejan de mostrarse tras 30 minutos. Al terminar, detén solamente el proceso de desarrollo de EventFlow con `Ctrl+C`; cierra esa terminal para descartar sus variables.

Para comprobar también la administración global, registra primero `superadmin@example.test` usando esa misma instalación conectada a `eventflow_qr_test`. En el cliente MariaDB conectado a 3307, con la cuenta eventflow_test, ejecuta únicamente sobre la base de pruebas:

```sql
UPDATE eventflow_qr_test.User SET isSuperAdmin = 1
WHERE email = 'superadmin@example.test' AND isActive = 1;
```

Inicia sesión con esa cuenta ficticia y abre **Administración global** en el menú. Puedes consultar las organizaciones, usuarios y auditoría, y probar las opciones confirmando los cambios. Una cuenta ordinaria recibe una respuesta 403 de los endpoints globales. Al terminar, devuelve el campo a `0` con la misma consulta y el mismo correo ficticio. Esta asignación controlada no verifica el correo ni crea una vía de promoción desde la aplicación.

## Calidad

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run format:check
npm run test:e2e
```

Las pruebas Playwright usan Google Chrome instalado y arrancan Vite temporalmente en el puerto 5174. Cubren rutas, consola, búsqueda, teclado, persistencia del tema y diseños de escritorio, tableta y móvil; las capturas se guardan en `apps/web/test-results/`, excluido de Git. Son verificaciones iniciales, no sustituyen una auditoría integral de accesibilidad.

Los comandos npm de prueba cargan apps/api/.env.testing, fuerzan el buzón local y desactivan envíos reales. Playwright usa una API aislada en 3001 y Google simulado.

El correo administrativo de la plataforma utiliza Nodemailer, con texto y HTML, límites persistentes por destinatario y hasta dos intentos. La tabla `TransactionalMail` guarda tipo, hash del destinatario, estado y número de intentos, sin guardar tokens ni contenido. El transporte SMTP institucional se configura mediante variables de entorno, exige TLS y permanece deshabilitado por defecto; necesita `MAIL_TRANSPORT=smtp`, `MAIL_REAL_SEND_ENABLED=1`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASSWORD` en producción. Nunca guardes esos valores sensibles en Git. **No se ha probado ningún envío SMTP real.** Los reintentos se ejecutan en el proceso y no constituyen una cola duradera: un reinicio puede interrumpir la entrega.

Los enlaces de correo utilizan `PUBLIC_APP_URL`, que debe coincidir con un origen permitido; en producción debe usar HTTPS. Los límites por IP usan la dirección observada por Express. Antes de instalar un proxy inverso hay que configurar de forma restringida y probar la identificación del cliente, sin confiar indiscriminadamente en cabeceras reenviadas.

Los mensajes de eventos, QR y certificados mantienen el requisito separado de utilizar la cuenta autorizada del organizador de la misma organización; ese sistema todavía no está implementado.

La ejecución exige eventflow_test sobre eventflow_qr_test en 127.0.0.1:3307.

La copia SQL previa a la migración se guardó en `storage/`, excluido de Git. Contiene información potencialmente sensible: mantén acceso restringido y realiza una prueba de restauración en una base aislada antes de confiar en ella como recuperación.

El 21 de diciembre `npm audit` reportó cuatro entradas altas en el árbol `prisma → @prisma/config → deepmerge-ts/effect`, también al usar `--omit=dev`. Propuso Prisma 7.10.1; la [guía oficial de actualización](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) indica cambios en configuración y adaptadores. Esta actualización principal y su compatibilidad con MariaDB deben probarse de forma aislada antes de aplicarse. No se ejecutó `npm audit fix --force`.

Revisión de 3.2: las cuatro entradas incluyen dos paquetes intermediarios (`prisma`, `@prisma/config`) y los paquetes transitivos `deepmerge-ts` y `effect`. [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) requiere objetos recursivos construidos para forzar agotamiento de pila; la aplicación no entrega objetos de solicitudes a la configuración CLI de Prisma. [GHSA-38f7-945m-qr2g](https://github.com/advisories/GHSA-38f7-945m-qr2g) afecta propagación de contexto en cargas concurrentes con Effect/RPC; no se identificó uso directo de RPC de Effect en el código de la aplicación. [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) afecta expresiones generadas por esquemas TemplateLiteral; no se identificó uso directo de esa API. Estas observaciones no demuestran ausencia de exposición transitiva. Como mitigación provisional, no procesar configuraciones Prisma de terceros, restringir la ejecución de la CLI y no exponer la aplicación en producción. Una migración mayor o sustitución forzada de transitivas requiere prueba de compatibilidad independiente.

Si 5174 está ocupado, asigna otro puerto libre mediante PLAYWRIGHT_PORT.

## OAuth y cuentas de correo conectadas

El inicio de sesión con Google solicita exclusivamente `openid`, `profile` y `email`. No se solicitan permisos de envío ni lectura de correo. El botón permanece deshabilitado si falta el identificador o secreto. La vinculación explícita y el acceso posterior a una cuenta existente se verificaron con Google real; el registro nuevo se verificó con un proveedor simulado.

No se vinculan cuentas por coincidencia de correo. Para vincular o desvincular, inicia sesión y abre **Perfil → Seguridad y sesiones → Proveedores de acceso**; si la sesión tiene más de cinco minutos, vuelve a iniciar sesión. El servidor impide quitar el último método de acceso disponible. El registro nuevo exige aceptar los términos y el tratamiento de datos en la pantalla de registro.

Si ya tienes una cuenta con contraseña, **Continuar con Google** no la vincula: primero accede con tu contraseña y pulsa **Vincular Google** en esa sección del perfil. Una vez vinculada, cierra sesión y podrás utilizar Google para acceder a la misma cuenta. La verificación del correo local sigue siendo necesaria para las operaciones que la exigen.

Para crear una cuenta con Google cuyo correo no sea Gmail ni Google Workspace, EventFlow envía un enlace de confirmación que debe abrirse **en el mismo navegador** donde se inició el registro. Hasta esa confirmación no se crea la cuenta. El enlace vence en diez minutos. La prueba local usa el buzón de desarrollo; el SMTP real todavía no se ha probado.

### Preparación de Google

1. En [Google Cloud Console](https://console.cloud.google.com/) crea o selecciona el proyecto EventFlow QR.
2. Abre **Google Auth Platform → Branding**, configura el nombre, correo de soporte y los datos de contacto que solicite la consola.
3. En **Audience**, selecciona la audiencia apropiada. Si eliges externa y el proyecto está en pruebas, agrega tus propias cuentas en **Test users**; no publiques la aplicación.
4. En **Data Access**, utiliza solo los alcances de identidad `openid`, `email` y `profile`. No agregues `gmail.send` para este inicio de sesión.
5. En **Clients**, crea un cliente OAuth de tipo **Web application**. Agrega el origen `http://localhost:5173` y la URI de redirección exacta `http://localhost:3000/api/auth/google/callback`.
6. Copia el **Client ID** y el **Client Secret** directamente a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `apps/api/.env`; conserva `GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback`. No compartas el secreto en el chat ni lo subas a Git.

Si Google rechaza la configuración del cliente, revisa que el identificador y el secreto completos correspondan al mismo cliente OAuth web y reinicia los servidores de EventFlow para cargar el archivo. El backend registra solo categorías y etapas del error, nunca la respuesta del proveedor, las credenciales, el código ni los tokens.

Fuentes oficiales: [configuración del cliente Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) y [OpenID Connect de Google](https://developers.google.com/identity/openid-connect/openid-connect).

Abre el archivo local con `notepad apps/api/.env`, modifica o agrega las variables de Google y guárdalo. Reinicia únicamente los servidores de desarrollo de EventFlow para cargar los cambios; no reinicies MariaDB. Para probar la confirmación sin enviar correos reales, activa el buzón local como se indica en la sección de comprobación anterior. En producción las URI deben usar HTTPS y el host del callback debe coincidir con el de `PUBLIC_APP_URL`.

La futura autorización de envío será independiente del inicio de sesión y solicitará únicamente `gmail.send` o `Mail.Send` delegado cuando corresponda. Los certificados, QR y comunicaciones de eventos deberán usar la cuenta autorizada del organizador responsable de la misma organización. El envío real de eventos, la renovación y el cifrado de credenciales de correo no están implementados. Nunca se solicitará acceso para leer, modificar o eliminar correos personales.

## Problemas frecuentes

- **`npm` bloqueado por PowerShell:** usa `npm.cmd` o habilita la ejecución de scripts para tu usuario si así lo decides.
- **Health devuelve 503:** revisa MariaDB, `DATABASE_URL` y que la migración se haya aplicado.
- **El puerto 5173 o 3000 está ocupado:** libera el proceso o ajusta `PORT` y `VITE_API_PROXY_TARGET` de forma consistente.
- **Prisma no conecta:** verifica host, puerto, usuario dedicado, contraseña y nombre de base de datos; no sustituyas la URL por una cuenta root permanente.
