# Arquitectura inicial

## Componentes

```mermaid
flowchart LR
  Browser[React + Vite] -->|/api mediante proxy| API[Express API]
  API -->|Prisma, mysql| DB[(MariaDB / XAMPP)]
  API -->|OAuth OIDC de identidad| Google[Google]
  API -->|OAuth OIDC de identidad| Microsoft[Microsoft Entra]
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

El acceso tradicional usará contraseña hasheada y sesiones revocables. Google y Microsoft se vincularán mediante OAuth 2.0/OIDC, separando autenticación de autorización de correo. La autorización de envío se almacena en `EmailAccount`, vinculada al usuario propietario y a su organización. Los tokens OAuth y la configuración SMTP se cifrarán antes de persistirlos; el navegador nunca los recibe.

En 3.6 `openid-client` realiza el intercambio de código con PKCE y valida state, nonce, issuer, audience, caducidad y firma del ID token. Para Microsoft se verifica además el tenant y el emisor asociado a la clave. Los identificadores persistidos son el `sub` de Google y la combinación de tenant y `sub` de Microsoft; no se vinculan cuentas por correo. El acceso crea la misma sesión revocable que la autenticación local. Las operaciones de vinculación y desvinculación exigen una sesión de menos de cinco minutos y no se permite retirar el último método disponible.

El estado temporal, PKCE y las confirmaciones de registro se conservan solo en memoria, con caducidad y una cookie HttpOnly vinculada al navegador. Un reinicio interrumpe el flujo y esta implementación no comparte estado entre instancias. Microsoft no se considera autoritativo para el correo; una cuenta nueva debe confirmar el buzón en el mismo navegador. Google debe afirmar `email_verified`; si el correo no es Gmail ni Workspace, también requiere confirmación propia. No se almacenan tokens de acceso ni actualización del proveedor. La vinculación y el acceso a una cuenta existente se verificaron con Google real; el registro nuevo con Google y la conexión real con Microsoft permanecen pendientes.

En 3.5 los enlaces de verificación y recuperación contienen un token aleatorio en el fragmento de URL; el cliente lo retira de la barra y lo envía por POST. MariaDB conserva únicamente su hash, vencimiento y estado de uso. Las transacciones serializan cambios de usuario, invalidan tokens anteriores y revocan sesiones al restablecer contraseña o confirmar un cambio de correo. Los límites por solicitud y destinatario persisten en `AuthThrottle`. `TransactionalMail` registra metadatos sin contenido; Nodemailer admite un buzón local en memoria y SMTP institucional con TLS. El buzón HTTP exige desarrollo, activación explícita y conexión local. Los reintentos son acotados y ocurren en el proceso, sin cola duradera; SMTP real no está verificado.

Para envío automático, una cola persistente futura usará exclusivamente el `EmailAccount` seleccionado y autorizado para el evento. Si expira o se revoca, sus trabajos se pausarán para reconexión. Google usará solo `gmail.send`; Microsoft solo el permiso delegado `Mail.Send`; SMTP es opcional. No se suplantarán remitentes ni se accederá a los buzones.

## Seguridad y escalabilidad

Los secretos se inyectan por entorno; `.env` está ignorado. La API aplica Helmet, CORS con lista explícita, límites de peticiones/cuerpo y errores sin detalles internos. Los siguientes controles se implementarán junto a los módulos que los necesiten: RBAC granular, CSRF para autenticación basada en cookies, auditoría, cifrado con rotación, cargas de archivo restringidas, trabajos persistentes y observabilidad. No se afirma cumplimiento legal; el manejo de consentimiento y retención se validará conforme a los requisitos aplicables, incluida la Ley 1581 de 2012.
