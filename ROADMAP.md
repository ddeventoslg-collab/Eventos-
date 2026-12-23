# Roadmap

**Fase 4 autorizada para desarrollo local.** MariaDB 11.4 LTS independiente en 3307 es el motor oficial. La subfase 3.7 queda abierta como deuda técnica. Se suspenden las correcciones de dependencias de Prisma.

## Fase 1 — Configuración y arquitectura inicial

Objetivo: crear el monorepo, comprobar herramientas, conectar MariaDB mediante Prisma, exponer estado y documentar la arquitectura inicial.

Criterios de aceptación: frontend y backend ejecutables, migración inicial aplicada, conexión real verificada, comunicación frontend/API, secretos ignorados y pruebas iniciales aprobadas.

Estado: completada y verificada el 8 de diciembre de 2026. Se instalaron dependencias, se aprovisionaron `eventflow_qr` y la base sombra aislada de Prisma, se aplicó la migración inicial y se verificaron API, MariaDB y proxy del frontend.

## Fase 2 — Identidad visual y navegación

Estado: implementada y verificada con las limitaciones descritas en `PROGRESS.md`. Incluye identidad vectorial, sistema de estilos y componentes, interfaz pública y administrativa, rutas, estados pendientes, tema persistente y navegación adaptable. Playwright revisa rutas y consola, teclado, tema y tres tamaños de pantalla. La Fase 3 requiere autorización explícita.

## Fase 3 — subfases

- 3.1 Registro e inicio de sesión tradicionales, sesión básica y protección inicial de rutas: implementada y verificada con las limitaciones de `PROGRESS.md`.
- 3.2 Gestión de sesiones y protección de rutas: implementada con renovación explícita y comprobaciones documentadas; ver `PROGRESS.md`.
- 3.3 Organizaciones y espacios de trabajo: implementada y verificada con las limitaciones documentadas en `PROGRESS.md`.
- 3.4 Usuarios, colaboradores, roles y permisos: implementada en el entorno local, con pruebas reales y las limitaciones descritas en `PROGRESS.md`.
- 3.5 Recuperación de contraseña y verificación de correo: implementada para pruebas locales; envío SMTP real pendiente de configuración y verificación autorizada. Ver `PROGRESS.md`.
- 3.6 Autenticación con Google: cerrada para el alcance autorizado. Los métodos oficiales son correo y contraseña o Google; la vinculación y el acceso con Google real se verificaron sobre una cuenta existente y el registro nuevo con proveedor simulado. La autorización futura de cuentas de correo es independiente. Ver `PROGRESS.md`.
- 3.7 Auditoría de seguridad y pruebas integrales: en curso; pendientes los riesgos de dependencias, sesiones concurrentes y la instalación histórica. Ver `SECURITY_AUDIT_FASE3.md`.

## Fase 4 — Gestión de eventos

- 4.1 Modelo ampliado, API por organización, permisos, ciclo de vida y auditoría transaccional.
- 4.2 Panel, agenda próxima, búsqueda, filtros, detalle, edición y confirmaciones.
- 4.3 Integración con MariaDB y pruebas de API y navegador. Resultados en PROGRESS.md.

## Fases posteriores (requieren autorización antes de iniciar)

3. Formularios dinámicos.
4. Inscripciones y participantes.
5. Códigos QR.
6. Acreditaciones y asistencias.
7. Editor y emisión de certificados.
8. Correos: cuentas conectadas Google/Microsoft, SMTP, colas y reintentos.
9. Dashboard, reportes y exportaciones.
10. Seguridad integral, rendimiento y pruebas finales.
11. Preparación controlada para producción.

Dependencias clave: los eventos requieren organización/autorización; formularios preceden inscripciones; inscripciones preceden QR, acreditaciones y certificados; las cuentas de correo requieren autenticación y aislamiento por organización.
