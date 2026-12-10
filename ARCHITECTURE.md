# Arquitectura inicial

## Componentes

```mermaid
flowchart LR
  Browser[React + Vite] -->|/api mediante proxy| API[Express API]
  API -->|Prisma, mysql| DB[(MariaDB / XAMPP)]
  API -->|futuro OAuth OIDC| Google[Google / Gmail API]
  API -->|futuro OAuth OIDC| Microsoft[Microsoft Graph]
  API -->|alternativa futura| SMTP[SMTP seguro]
```

El monorepo usa npm workspaces: `apps/web` contiene el cliente, `apps/api` la API y `packages/shared` queda reservado para contratos compartidos. El almacenamiento local no se confirma en Git.

## Interfaz de Fase 2

React Router organiza rutas públicas y de preparación administrativa; `navigation.ts` centraliza enlaces, etiquetas y búsqueda. `AppShell` aporta navegación adaptable, menús y migas. Los componentes en `ui/` comparten estilos mediante variables CSS y el tema se guarda en almacenamiento local del navegador. El dashboard usa estados pendientes en vez de estadísticas inventadas. Las rutas administrativas aún no tienen autenticación ni aislamiento implementados y son exclusivamente para desarrollo local.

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

Avance de Fase 3: `security/tokens.ts`, `security/validation.ts` y `security/permissions.ts` contienen primitivas y políticas aisladas con pruebas unitarias. Ninguna está conectada todavía a rutas o sesiones, y no constituye una protección efectiva hasta integrar persistencia, validación de sesión y comprobación por recurso. La migración `20261210150000_auth_foundations` fue generada pero aún no aplicada ni comprobada sobre una base real.

El acceso tradicional usará contraseña hasheada y sesiones revocables. Google y Microsoft se vincularán mediante OAuth 2.0/OIDC, separando autenticación de autorización de correo. La autorización de envío se almacena en `EmailAccount`, vinculada al usuario propietario y a su organización. Los tokens OAuth y la configuración SMTP se cifrarán antes de persistirlos; el navegador nunca los recibe.

Para envío automático, una cola persistente futura usará exclusivamente el `EmailAccount` seleccionado y autorizado para el evento. Si expira o se revoca, sus trabajos se pausarán para reconexión. Google usará solo `gmail.send`; Microsoft solo el permiso delegado `Mail.Send`; SMTP es opcional. No se suplantarán remitentes ni se accederá a los buzones.

## Seguridad y escalabilidad

Los secretos se inyectan por entorno; `.env` está ignorado. La API aplica Helmet, CORS con lista explícita, límites de peticiones/cuerpo y errores sin detalles internos. Los siguientes controles se implementarán junto a los módulos que los necesiten: RBAC granular, CSRF para autenticación basada en cookies, auditoría, cifrado con rotación, cargas de archivo restringidas, trabajos persistentes y observabilidad. No se afirma cumplimiento legal; el manejo de consentimiento y retención se validará conforme a los requisitos aplicables, incluida la Ley 1581 de 2012.
