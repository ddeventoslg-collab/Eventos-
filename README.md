# EventFlow QR

Plataforma web SaaS multi-organización para crear eventos, recibir inscripciones, controlar acreditaciones mediante QR, emitir certificados y enviar comunicaciones desde la cuenta autorizada del organizador.

La implementación actual incluye la base técnica de la Fase 1 y la identidad visual, navegación y estructura de interfaz de la Fase 2. Las pantallas de gestión son estructuras iniciales; autenticación, eventos, correos, certificados y los demás módulos funcionales se implementarán en sus fases autorizadas.

**Fase 3 en curso:** el registro, acceso por correo y espacios de organización están disponibles. La verificación de correo, recuperación, OAuth y gestión avanzada de colaboradores siguen pendientes. No uses datos reales ni expongas esta versión a internet.

En **Perfil → Seguridad y sesiones** puedes consultar sesiones activas, renovar la actual, revocar una sesión, cerrar las demás o cerrar todas y revisar actividad. La renovación es explícita y cambia el token; reutilizar el token inmediatamente anterior revoca la sesión. Los inicios de sesión están sujetos a límites persistentes por cuenta y por IP en memoria. En producción se requiere HTTPS para los orígenes CORS y la cookie es Secure. La autorización por organización cubre solo las rutas de organizaciones implementadas.

Al iniciar sesión sin membresías activas, crea una organización con nombre e identificador único. El selector superior permite crear otra, cambiar la activa o editarla. Cada pestaña mantiene su selección por separado; el servidor valida cada acceso. En configuración puedes cargar un PNG, JPEG o WebP de hasta 300 KB después de crearla, y el propietario puede archivarla. El correo de contacto no es un remitente autorizado.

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

Abre `http://localhost:5173/`, selecciona «Crear una cuenta» desde inicio de sesión, registra nombre, correo y contraseña de al menos 12 caracteres, y acepta las casillas. Inicia sesión con los mismos datos; tu nombre aparecerá en el encabezado. Desde el menú de perfil puedes cerrar sesión. La verificación de correo aún está pendiente y los módulos de negocio aún no están habilitados. El buscador de navegación admite `Ctrl+K` (o `⌘+K`), `Enter` y `Escape`; el selector de tema se conserva en el navegador.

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

La prueba `database.integration.test.ts` solo se ejecuta si se define `EVENTFLOW_TEST_DATABASE_URL` con una URL cuyo host sea `127.0.0.1` y base `eventflow_qr_test`. Mantén la credencial fuera de Git. Sin esa variable la prueba se omite; no apunta automáticamente a la base de desarrollo.

La copia SQL previa a la migración se guardó en `storage/`, excluido de Git. Contiene información potencialmente sensible: mantén acceso restringido y realiza una prueba de restauración en una base aislada antes de confiar en ella como recuperación.

El 10 de diciembre la auditoría npm seguía reportando cuatro entradas altas en el árbol `prisma → @prisma/config → deepmerge-ts/effect`. La solución propuesta por npm requiere migrar de Prisma 6 a 7; la [guía oficial de actualización](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) indica cambios en configuración y adaptadores. Esta actualización y su compatibilidad con MariaDB deben probarse de forma aislada antes de aplicarse. No se ejecutó `npm audit fix --force`.

Revisión de 3.2: las cuatro entradas incluyen dos paquetes intermediarios (`prisma`, `@prisma/config`) y los paquetes transitivos `deepmerge-ts` y `effect`. [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) requiere objetos recursivos construidos para forzar agotamiento de pila; la aplicación no entrega objetos de solicitudes a la configuración CLI de Prisma. [GHSA-38f7-945m-qr2g](https://github.com/advisories/GHSA-38f7-945m-qr2g) afecta propagación de contexto en cargas concurrentes con Effect/RPC; no se identificó uso directo de RPC de Effect en el código de la aplicación. [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) afecta expresiones generadas por esquemas TemplateLiteral; no se identificó uso directo de esa API. Estas observaciones no demuestran ausencia de exposición transitiva. Como mitigación provisional, no procesar configuraciones Prisma de terceros, restringir la ejecución de la CLI y no exponer la aplicación en producción. Una migración mayor o sustitución forzada de transitivas requiere prueba de compatibilidad independiente.

Si el puerto 5173 está ocupado, en PowerShell puede usarse otro: `$env:PLAYWRIGHT_PORT='5174'; npm.cmd run test:e2e`.

## XAMPP y MariaDB

XAMPP es solo el entorno local. Apache puede servir phpMyAdmin, pero EventFlow QR siempre usa la API Express. La aplicación debe conectar a `127.0.0.1`, no a un usuario administrador permanente. Mantén `utf8mb4` y `utf8mb4_unicode_ci` para la base de datos.

Si 3306 está ocupado, identifica el proceso antes de cambiar puertos. Si MariaDB no inicia, consulta el registro de XAMPP antes de modificar archivos de configuración. No borres directorios de datos de XAMPP para corregir un fallo.

## OAuth y cuentas de correo conectadas

Fase 1 solo prepara el modelo y las variables; no hay conexión OAuth activa ni se envían correos.

**Estado actual:** los callbacks de ejemplo todavía no están implementados. Los pasos siguientes preparan las credenciales para una integración futura; no permiten iniciar sesión hasta que se implemente y pruebe el flujo.

### Preparación de Google

1. En Google Cloud Console crea o selecciona un proyecto y configura la pantalla de consentimiento en Google Auth Platform con nombre de aplicación, correos de contacto y audiencia apropiada.
2. Si la audiencia es externa y está en pruebas, agrega las cuentas de prueba autorizadas. No publiques la aplicación para completar esta fase.
3. En Clientes, crea credenciales OAuth de tipo aplicación web y registra la URI local indicada en `GOOGLE_REDIRECT_URI`. Confirma la URI definitiva cuando exista la implementación del callback.
4. Copia el Client ID y Client Secret solo a `apps/api/.env`. Para inicio de sesión se prevén `openid`, `email` y `profile`; `gmail.send` es un consentimiento separado para una fase posterior.
5. Antes de producción, revisa el estado de publicación y la verificación que Google exija para los permisos realmente solicitados.

Fuentes oficiales: [configuración del cliente Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) y [OpenID Connect de Google](https://developers.google.com/identity/openid-connect/openid-connect).

### Preparación de Microsoft

1. En el centro de administración Microsoft Entra, entra a Registros de aplicaciones y crea una aplicación con el tipo de cuentas compatibles con cuentas personales e institucionales, si tu tenant lo permite.
2. En Autenticación agrega una plataforma Web y registra la URI local indicada en `MICROSOFT_REDIRECT_URI`; confirma la ruta definitiva cuando exista el callback.
3. En Certificados y secretos crea un secreto de cliente para desarrollo y guárdalo junto al identificador de aplicación exclusivamente en `apps/api/.env`. No lo compartas por chat ni lo guardes en Git.
4. Para identidad se prevén `openid`, `profile` y `email`. La autorización delegada `Mail.Send` corresponde a un consentimiento posterior y separado. Algunas organizaciones pueden requerir aprobación administrativa.
5. Antes de producción registra las URI HTTPS definitivas y revisa las políticas y consentimiento aplicables al tenant.

Fuentes oficiales: [registro de aplicaciones de Microsoft](https://learn.microsoft.com/en-us/graph/auth-register-app-v2) y [flujo de autorización con PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).

Para Google, crea un proyecto en Google Cloud Console, configura la pantalla de consentimiento, habilita Gmail API y crea un cliente OAuth de tipo web. Registra `GOOGLE_REDIRECT_URI` (localmente `http://localhost:3000/api/auth/google/callback`). La futura autorización separará el inicio de sesión (OIDC: `openid`, `email`, `profile`) de la autorización explícita de envío (`https://www.googleapis.com/auth/gmail.send`). Para producción, registrar las URI definitivas y completar la verificación requerida por Google antes de solicitar el alcance sensible de Gmail.

Para Microsoft, registra una aplicación web en Microsoft Entra ID, agrega `MICROSOFT_REDIRECT_URI` (localmente `http://localhost:3000/api/auth/microsoft/callback`) y configura permisos delegados `openid`, `profile`, `email`, `offline_access` y `Mail.Send`. Según el tenant, un administrador puede tener que conceder consentimiento. No solicitar `Mail.Read`, `Mail.ReadWrite` ni permisos de eliminación.

Guarda `GOOGLE_CLIENT_SECRET` y `MICROSOFT_CLIENT_SECRET` solo en el backend. La aplicación futura cifrará los tokens de cuentas conectadas, usará PKCE/state/nonce, no los expondrá al navegador y pausará envíos si el proveedor exige reconexión. SMTP permanecerá como alternativa segura; nunca se solicitará la contraseña personal de Gmail o Microsoft.

## Problemas frecuentes

- **`npm` bloqueado por PowerShell:** usa `npm.cmd` o habilita la ejecución de scripts para tu usuario si así lo decides.
- **Health devuelve 503:** revisa MariaDB, `DATABASE_URL` y que la migración se haya aplicado.
- **El puerto 5173 o 3000 está ocupado:** libera el proceso o ajusta `PORT` y `VITE_API_PROXY_TARGET` de forma consistente.
- **Prisma no conecta:** verifica host, puerto, usuario dedicado, contraseña y nombre de base de datos; no sustituyas la URL por una cuenta root permanente.
