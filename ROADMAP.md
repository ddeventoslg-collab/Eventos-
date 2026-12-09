# Roadmap

## Fase 1 — Configuración y arquitectura inicial

Objetivo: crear el monorepo, comprobar herramientas, conectar MariaDB mediante Prisma, exponer estado y documentar la arquitectura inicial.

Criterios de aceptación: frontend y backend ejecutables, migración inicial aplicada, conexión real verificada, comunicación frontend/API, secretos ignorados y pruebas iniciales aprobadas.

Estado: completada y verificada el 8 de diciembre de 2026. Se instalaron dependencias, se aprovisionaron `eventflow_qr` y la base sombra aislada de Prisma, se aplicó la migración inicial y se verificaron API, MariaDB y proxy del frontend. La siguiente fase queda bloqueada hasta autorización explícita.

## Fases posteriores (requieren autorización antes de iniciar)

1. Diseño visual, navegación y sistema de diseño.
2. Autenticación local/OAuth, organizaciones, roles y aislamiento.
3. Eventos y configuraciones de evento.
4. Formularios dinámicos.
5. Inscripciones y participantes.
6. Códigos QR.
7. Acreditaciones y asistencias.
8. Editor y emisión de certificados.
9. Correos: cuentas conectadas Google/Microsoft, SMTP, colas y reintentos.
10. Dashboard, reportes y exportaciones.
11. Seguridad integral, rendimiento y pruebas finales.
12. Preparación controlada para producción.

Dependencias clave: los eventos requieren organización/autorización; formularios preceden inscripciones; inscripciones preceden QR, acreditaciones y certificados; las cuentas de correo requieren autenticación y aislamiento por organización.
