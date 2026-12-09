# EventFlow QR

Plataforma web SaaS multi-organización para crear eventos, recibir inscripciones, controlar acreditaciones mediante QR, emitir certificados y enviar comunicaciones desde la cuenta autorizada del organizador.

La implementación actual incluye la base técnica de la Fase 1 y la identidad visual, navegación y estructura de interfaz de la Fase 2. Las pantallas de gestión son estructuras iniciales; autenticación, eventos, correos, certificados y los demás módulos funcionales se implementarán en sus fases autorizadas.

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

Abre `http://localhost:5173/` para ver la página pública y selecciona «Explorar plataforma» para acceder a la estructura administrativa. También puedes visitar `http://localhost:5173/app`. La vista no requiere inicio de sesión durante esta fase y no debe exponerse en internet. El buscador de navegación admite `Ctrl+K` (o `⌘+K`), `Enter` y `Escape`; el selector de tema se conserva en el navegador.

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

## XAMPP y MariaDB

XAMPP es solo el entorno local. Apache puede servir phpMyAdmin, pero EventFlow QR siempre usa la API Express. La aplicación debe conectar a `127.0.0.1`, no a un usuario administrador permanente. Mantén `utf8mb4` y `utf8mb4_unicode_ci` para la base de datos.

Si 3306 está ocupado, identifica el proceso antes de cambiar puertos. Si MariaDB no inicia, consulta el registro de XAMPP antes de modificar archivos de configuración. No borres directorios de datos de XAMPP para corregir un fallo.

## OAuth y cuentas de correo conectadas

Fase 1 solo prepara el modelo y las variables; no hay conexión OAuth activa ni se envían correos.

Para Google, crea un proyecto en Google Cloud Console, configura la pantalla de consentimiento, habilita Gmail API y crea un cliente OAuth de tipo web. Registra `GOOGLE_REDIRECT_URI` (localmente `http://localhost:3000/api/auth/google/callback`). La futura autorización separará el inicio de sesión (OIDC: `openid`, `email`, `profile`) de la autorización explícita de envío (`https://www.googleapis.com/auth/gmail.send`). Para producción, registrar las URI definitivas y completar la verificación requerida por Google antes de solicitar el alcance sensible de Gmail.

Para Microsoft, registra una aplicación web en Microsoft Entra ID, agrega `MICROSOFT_REDIRECT_URI` (localmente `http://localhost:3000/api/auth/microsoft/callback`) y configura permisos delegados `openid`, `profile`, `email`, `offline_access` y `Mail.Send`. Según el tenant, un administrador puede tener que conceder consentimiento. No solicitar `Mail.Read`, `Mail.ReadWrite` ni permisos de eliminación.

Guarda `GOOGLE_CLIENT_SECRET` y `MICROSOFT_CLIENT_SECRET` solo en el backend. La aplicación futura cifrará los tokens de cuentas conectadas, usará PKCE/state/nonce, no los expondrá al navegador y pausará envíos si el proveedor exige reconexión. SMTP permanecerá como alternativa segura; nunca se solicitará la contraseña personal de Gmail o Microsoft.

## Problemas frecuentes

- **`npm` bloqueado por PowerShell:** usa `npm.cmd` o habilita la ejecución de scripts para tu usuario si así lo decides.
- **Health devuelve 503:** revisa MariaDB, `DATABASE_URL` y que la migración se haya aplicado.
- **El puerto 5173 o 3000 está ocupado:** libera el proceso o ajusta `PORT` y `VITE_API_PROXY_TARGET` de forma consistente.
- **Prisma no conecta:** verifica host, puerto, usuario dedicado, contraseña y nombre de base de datos; no sustituyas la URL por una cuenta root permanente.
