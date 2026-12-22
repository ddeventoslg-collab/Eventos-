# EventFlow QR

Plataforma web SaaS multi-organización para crear eventos, recibir inscripciones, controlar acreditaciones mediante QR, emitir certificados y enviar comunicaciones desde la cuenta autorizada del organizador.

La implementación actual incluye la base técnica, la identidad visual, autenticación local y gestión de organizaciones. Los módulos de eventos, correos y certificados siguen pendientes de sus fases autorizadas.

**Fase 3 en curso:** registro, verificación de correo, recuperación de contraseña y gestión de organizaciones y colaboradores están disponibles para pruebas locales. La vinculación y el acceso a una cuenta existente con Google real fueron confirmados por el usuario y comprobados en MariaDB. Microsoft se ha probado con un proveedor simulado, pero la conexión real sigue pendiente. Los envíos SMTP reales no se han verificado; no uses datos reales ni expongas esta versión a internet.

En **Perfil → Seguridad y sesiones** puedes consultar sesiones activas, renovar la actual, revocar una sesión, cerrar las demás o cerrar todas y revisar actividad. La renovación es explícita y cambia el token; reutilizar el token inmediatamente anterior revoca la sesión. Los inicios de sesión están sujetos a límites persistentes por cuenta y por IP en memoria. En producción se requiere HTTPS para los orígenes CORS y la cookie es Secure. La autorización por organización cubre solo las rutas de organizaciones implementadas.

Al iniciar sesión sin membresías activas, crea una organización con nombre e identificador único. El selector superior permite crear otra, cambiar la activa o editarla. Cada pestaña mantiene su selección por separado; el servidor valida cada acceso. En configuración puedes cargar un PNG, JPEG o WebP de hasta 300 KB después de crearla, y el propietario puede archivarla. El correo de contacto no es un remitente autorizado.

La sección **Usuarios y colaboradores** permite administrar membresías e invitaciones. La aceptación exige iniciar sesión con la cuenta destinataria verificada. En el entorno local, las invitaciones aparecen en el buzón de pruebas sin enviar correos reales. Los permisos de eventos y envíos son reservas para módulos futuros, no habilitan esas funciones.

El rol global de superadministrador es independiente de las membresías: permite supervisar organizaciones, suspender o reactivar usuarios y organizaciones, controlar el registro público y consultar la auditoría global. El servidor impide suspender una cuenta propietaria o superadministradora; al suspender otra cuenta revoca sus sesiones. El registro y las invitaciones nunca conceden este rol. Su asignación inicial es una operación administrativa explícita sobre la base de datos, sin interfaz pública para conceder privilegios. El acceso global requiere una sesión válida y se valida de nuevo en el servidor. Antes de usarlo fuera del entorno local se requieren controles de aprovisionamiento y autenticación reforzada adecuados.

## Tecnologías

- React, TypeScript, Vite y Tailwind CSS.
- Node.js, Express, Zod, Helmet, CORS y rate limiting.
- MariaDB de XAMPP y Prisma (`mysql`).
- Vitest y Supertest; ESLint y Prettier.

## Requisitos locales

- Node.js 22.12 a menor que 27 y npm 10 o superior.
- XAMPP con MariaDB disponible en `127.0.0.1:3306`.
- Git.

## Instalación y configuración

1. Instala las dependencias desde la raíz:

   ```bash
   npm install
   ```

2. Copia `apps/api/.env.example` como `apps/api/.env` y sustituye los marcadores por secretos locales. No subas ese archivo.

3. Inicia MariaDB desde el panel de XAMPP y comprueba que el puerto 3306 esté disponible.

4. Crea la base de datos con `utf8mb4` y un usuario dedicado, restringido a `127.0.0.1`, con privilegios solo sobre `eventflow_qr`. Para `prisma migrate dev`, crea además la base local aislada `eventflow_qr_shadow` y colócala en `SHADOW_DATABASE_URL`; Prisma puede restablecerla durante el cálculo de migraciones. No configures el usuario `root` en `DATABASE_URL`.

5. Genera Prisma y aplica migraciones versionadas:

   ```bash
   npm run prisma:generate
   npm run prisma:migrate -- --name init
   ```

   En entornos no interactivos con una migración ya versionada, usa `npm run prisma:deploy`.

## Ejecución

```bash
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:3000`
- Estado: `http://localhost:3000/api/health`
- phpMyAdmin: `http://localhost/phpmyadmin`

El endpoint `GET /api/health` está disponible directamente y mediante el proxy de Vite. Si MariaDB no responde, devuelve `503`.

Abre `http://localhost:5173/`, selecciona «Crear una cuenta», registra nombre, correo y contraseña de al menos 12 caracteres, y acepta las casillas. La verificación y recuperación requieren configurar un transporte. El buscador de navegación admite `Ctrl+K` (o `⌘+K`), `Enter` y `Escape`; el selector de tema se conserva en el navegador.

### Comprobación local controlada de colaboradores

El siguiente recorrido modifica exclusivamente `eventflow_qr_test`. Comprueba que MariaDB está activa y que los puertos 3000 y 5173 están libres. En PowerShell, desde la raíz del proyecto, prepara la URL de pruebas a partir de tu configuración local, sin mostrarla, y arranca la aplicación en esa misma terminal:

```powershell
$linea = Get-Content -LiteralPath 'apps/api/.env' | Where-Object { $_ -match '^DATABASE_URL=' }
$urlLocal = $linea.Substring(13).Trim('"')
$destino = [Uri]$urlLocal
if ($destino.Host -ne '127.0.0.1' -or $destino.AbsolutePath -ne '/eventflow_qr') { throw 'Revisa la URL local; no se iniciará la prueba.' }
$env:DATABASE_URL = $urlLocal.Substring(0, $urlLocal.LastIndexOf('/') + 1) + 'eventflow_qr_test'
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

Usa únicamente cuentas ficticias en este recorrido. El buzón local requiere desarrollo y las dos variables indicadas; sus mensajes se pierden al reiniciar el servidor y dejan de mostrarse tras 30 minutos. Al terminar, detén solamente el proceso de desarrollo de EventFlow con `Ctrl+C`; XAMPP permanece activo.

Para comprobar también la administración global, registra primero `superadmin@example.test` usando esa misma instalación conectada a `eventflow_qr_test`. En phpMyAdmin, con una cuenta administradora local, ejecuta únicamente sobre la base de pruebas:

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

Las pruebas Playwright usan Google Chrome instalado y arrancan Vite temporalmente en el puerto 5173. Cubren rutas, consola, búsqueda, teclado, persistencia del tema y diseños de escritorio, tableta y móvil; las capturas se guardan en `apps/web/test-results/`, excluido de Git. Son verificaciones iniciales, no sustituyen una auditoría integral de accesibilidad.

Para las pruebas de integración define `EVENTFLOW_TEST_DATABASE_URL` con la URL de `eventflow_qr_test` y `MAIL_TRANSPORT=local`; para Playwright con buzón activa también `LOCAL_MAILBOX_ENABLED=1` y fija `PUBLIC_APP_URL` al origen local de Vite. No se envían mensajes reales.

El correo administrativo de la plataforma utiliza Nodemailer, con texto y HTML, límites persistentes por destinatario y hasta dos intentos. La tabla `TransactionalMail` guarda tipo, hash del destinatario, estado y número de intentos, sin guardar tokens ni contenido. El transporte SMTP institucional se configura mediante variables de entorno, exige TLS y permanece deshabilitado por defecto; necesita `MAIL_TRANSPORT=smtp`, `MAIL_REAL_SEND_ENABLED=1`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASSWORD` en producción. Nunca guardes esos valores sensibles en Git. **No se ha probado ningún envío SMTP real.** Los reintentos se ejecutan en el proceso y no constituyen una cola duradera: un reinicio puede interrumpir la entrega.

Los enlaces de correo utilizan `PUBLIC_APP_URL`, que debe coincidir con un origen permitido; en producción debe usar HTTPS. Los límites por IP usan la dirección observada por Express. Antes de instalar un proxy inverso hay que configurar de forma restringida y probar la identificación del cliente, sin confiar indiscriminadamente en cabeceras reenviadas.

Los mensajes de eventos, QR y certificados mantienen el requisito separado de utilizar la cuenta autorizada del organizador de la misma organización; ese sistema todavía no está implementado.

La prueba `database.integration.test.ts` solo se ejecuta si se define `EVENTFLOW_TEST_DATABASE_URL` con una URL cuyo host sea `127.0.0.1` y base `eventflow_qr_test`. Mantén la credencial fuera de Git. Sin esa variable la prueba se omite; no apunta automáticamente a la base de desarrollo.

La copia SQL previa a la migración se guardó en `storage/`, excluido de Git. Contiene información potencialmente sensible: mantén acceso restringido y realiza una prueba de restauración en una base aislada antes de confiar en ella como recuperación.

El 21 de diciembre `npm audit` reportó cuatro entradas altas en el árbol `prisma → @prisma/config → deepmerge-ts/effect`, también al usar `--omit=dev`. Propuso Prisma 7.10.1; la [guía oficial de actualización](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) indica cambios en configuración y adaptadores. Esta actualización principal y su compatibilidad con MariaDB deben probarse de forma aislada antes de aplicarse. No se ejecutó `npm audit fix --force`.

Revisión de 3.2: las cuatro entradas incluyen dos paquetes intermediarios (`prisma`, `@prisma/config`) y los paquetes transitivos `deepmerge-ts` y `effect`. [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) requiere objetos recursivos construidos para forzar agotamiento de pila; la aplicación no entrega objetos de solicitudes a la configuración CLI de Prisma. [GHSA-38f7-945m-qr2g](https://github.com/advisories/GHSA-38f7-945m-qr2g) afecta propagación de contexto en cargas concurrentes con Effect/RPC; no se identificó uso directo de RPC de Effect en el código de la aplicación. [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) afecta expresiones generadas por esquemas TemplateLiteral; no se identificó uso directo de esa API. Estas observaciones no demuestran ausencia de exposición transitiva. Como mitigación provisional, no procesar configuraciones Prisma de terceros, restringir la ejecución de la CLI y no exponer la aplicación en producción. Una migración mayor o sustitución forzada de transitivas requiere prueba de compatibilidad independiente.

Si el puerto 5173 está ocupado, en PowerShell puede usarse otro: `$env:PLAYWRIGHT_PORT='5174'; npm.cmd run test:e2e`.

## XAMPP y MariaDB

XAMPP es solo el entorno local. Apache puede servir phpMyAdmin, pero EventFlow QR siempre usa la API Express. La aplicación debe conectar a `127.0.0.1`, no a un usuario administrador permanente. Mantén `utf8mb4` y `utf8mb4_unicode_ci` para la base de datos.

Si 3306 está ocupado, identifica el proceso antes de cambiar puertos. Si MariaDB no inicia, consulta el registro de XAMPP antes de modificar archivos de configuración. No borres directorios de datos de XAMPP para corregir un fallo.

## OAuth y cuentas de correo conectadas

El inicio de sesión OAuth solicita exclusivamente `openid`, `profile` y `email`. No se solicitan permisos de envío ni lectura de correo. Los botones permanecen deshabilitados si falta el identificador o secreto de cada proveedor. Se verificaron con Google real la vinculación explícita y el acceso posterior a una cuenta existente; el registro nuevo con Google y la conexión real con Microsoft siguen pendientes de verificación.

No se vinculan cuentas por coincidencia de correo. Para vincular o desvincular, inicia sesión y abre **Perfil → Seguridad y sesiones → Proveedores de acceso**; si la sesión tiene más de cinco minutos, vuelve a iniciar sesión. El servidor impide quitar el último método de acceso disponible. El registro nuevo exige aceptar los términos y el tratamiento de datos en la pantalla de registro.

Si ya tienes una cuenta con contraseña, **Continuar con Google** no la vincula: primero accede con tu contraseña y pulsa **Vincular Google** en esa sección del perfil. Una vez vinculada, cierra sesión y podrás utilizar Google para acceder a la misma cuenta. La verificación del correo local sigue siendo necesaria para las operaciones que la exigen.

Microsoft no garantiza que su campo de correo demuestre la propiedad del buzón. Para crear una cuenta nueva con Microsoft, y también con una cuenta Google cuyo correo no sea Gmail ni Google Workspace, EventFlow envía un enlace de confirmación que debe abrirse **en el mismo navegador** donde se inició el registro. Hasta esa confirmación no se crea la cuenta. El enlace vence en diez minutos. La prueba local usa el buzón de desarrollo; el SMTP real todavía no se ha probado. Si Microsoft no proporciona correo, no es posible crear una cuenta nueva con ese proveedor; se puede entrar por otro método y vincularlo desde el perfil.

### Preparación de Google

1. En [Google Cloud Console](https://console.cloud.google.com/) crea o selecciona el proyecto EventFlow QR.
2. Abre **Google Auth Platform → Branding**, configura el nombre, correo de soporte y los datos de contacto que solicite la consola.
3. En **Audience**, selecciona la audiencia apropiada. Si eliges externa y el proyecto está en pruebas, agrega tus propias cuentas en **Test users**; no publiques la aplicación.
4. En **Data Access**, utiliza solo los alcances de identidad `openid`, `email` y `profile`. No agregues `gmail.send` para este inicio de sesión.
5. En **Clients**, crea un cliente OAuth de tipo **Web application**. Agrega el origen `http://localhost:5173` y la URI de redirección exacta `http://localhost:3000/api/auth/google/callback`.
6. Copia el **Client ID** y el **Client Secret** directamente a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `apps/api/.env`; conserva `GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback`. No compartas el secreto en el chat ni lo subas a Git.

Si Google rechaza la configuración del cliente, revisa que el identificador y el secreto completos correspondan al mismo cliente OAuth web y reinicia los servidores de EventFlow para cargar el archivo. El backend registra solo categorías y etapas del error, nunca la respuesta del proveedor, las credenciales, el código ni los tokens.

Fuentes oficiales: [configuración del cliente Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) y [OpenID Connect de Google](https://developers.google.com/identity/openid-connect/openid-connect).

### Preparación de Microsoft

1. En [Microsoft Entra admin center](https://entra.microsoft.com/), abre **Identity → Applications → App registrations → New registration**.
2. Pon nombre a la aplicación y selecciona el tipo compatible con **cuentas de cualquier directorio organizativo y cuentas personales de Microsoft**, si tu organización lo permite.
3. En **Redirect URI**, selecciona **Web** y registra exactamente `http://localhost:3000/api/auth/microsoft/callback`. Si ya creaste la aplicación, usa **Authentication → Add a platform → Web**.
4. En **Overview**, copia **Application (client) ID** a `MICROSOFT_CLIENT_ID` en `apps/api/.env` y utiliza `MICROSOFT_TENANT_ID=common` para admitir cuentas personales y organizativas.
5. En **Certificates & secrets → Client secrets**, crea un secreto y copia su **Value** directamente a `MICROSOFT_CLIENT_SECRET` en el archivo local. Guarda el valor cuando se muestre; no lo publiques ni lo compartas por chat.
6. Conserva `MICROSOFT_REDIRECT_URI=http://localhost:3000/api/auth/microsoft/callback`. Para esta fase solo se solicitan `openid`, `profile` y `email`; no agregues `Mail.Send` ni permisos de lectura. Algunas instituciones exigen consentimiento administrativo.

Elige **Web**, no SPA: el callback pertenece al backend. Usa el **Value** del secreto, no su identificador; Microsoft solo lo muestra al crearlo. El flujo usa el endpoint v2.0 y no requiere agregar `User.Read` para obtener un ID token. No habilites implicit grant ni agregues permisos de Graph para esta prueba de identidad.

Fuentes oficiales: [registro de aplicaciones de Microsoft](https://learn.microsoft.com/en-us/graph/auth-register-app-v2) y [flujo de autorización con PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).

Abre el archivo local con `notepad apps/api/.env`, modifica o agrega las variables indicadas y guárdalo. Reinicia únicamente los servidores de desarrollo de EventFlow para cargar los cambios; no reinicies MariaDB. Para probar la confirmación sin enviar correos reales, activa el buzón local como se indica en la sección de comprobación anterior. En producción las URI deben usar HTTPS y el host del callback debe coincidir con el de `PUBLIC_APP_URL`.

La futura autorización de envío será independiente del inicio de sesión y solicitará únicamente `gmail.send` o `Mail.Send` delegado cuando corresponda. Los certificados, QR y comunicaciones de eventos deberán usar la cuenta autorizada del organizador responsable de la misma organización. El envío real de eventos, la renovación y el cifrado de credenciales de correo no están implementados. Nunca se solicitará acceso para leer, modificar o eliminar correos personales.

## Problemas frecuentes

- **`npm` bloqueado por PowerShell:** usa `npm.cmd` o habilita la ejecución de scripts para tu usuario si así lo decides.
- **Health devuelve 503:** revisa MariaDB, `DATABASE_URL` y que la migración se haya aplicado.
- **El puerto 5173 o 3000 está ocupado:** libera el proceso o ajusta `PORT` y `VITE_API_PROXY_TARGET` de forma consistente.
- **Prisma no conecta:** verifica host, puerto, usuario dedicado, contraseña y nombre de base de datos; no sustituyas la URL por una cuenta root permanente.
