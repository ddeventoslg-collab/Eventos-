# Roadmap

**Fase 12 — auditoría final y preparación de despliegue, en desarrollo local.** La Fase 11 quedó implementada y verificada localmente. MariaDB 11.4 LTS independiente en 3307 es el motor oficial. La subfase 3.7 permanece abierta; las alertas previas de Prisma se corrigieron en el commit `13ac24b`. El bloque actual mitiga y prueba las renovaciones concurrentes de sesión. No se autoriza un despliegue público.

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

Completada. El usuario confirmó manualmente la creación, los filtros y la cancelación.

- 4.1 Modelo ampliado, API por organización, permisos, ciclo de vida y auditoría transaccional.
- 4.2 Panel, agenda próxima, búsqueda, filtros, detalle, edición y confirmaciones.
- 4.3 Integración con MariaDB y pruebas de API y navegador. Resultados en PROGRESS.md.

## Fase 5 — Formularios personalizados

Completada. El usuario confirmó la creación manual de formularios.

- Constructor por evento, 14 tipos de elementos, opciones, orden, obligatoriedad y vista previa.
- Identidad gráfica, instrucciones, mensajes y texto del botón.
- Borradores con control de revisiones, publicaciones independientes y consulta del historial.
- Validación común, permisos de organización, auditoría y pruebas con MariaDB y Chrome. Ver PROGRESS.md.

## Fase 6 — Inscripciones y gestión de participantes

Completada. El usuario confirmó el funcionamiento de formularios e inscripciones.

- Portal local sin cuenta para eventos publicados con formulario habilitado.
- Fechas, cupos, regla de duplicados por correo, consentimiento y versión de las respuestas.
- Panel por evento con altas manuales, detalle, edición, estados, búsqueda, filtros y CSV.
- Resultados de concurrencia, seguridad y navegador en PROGRESS.md.

## Fase 7 — Generación y verificación de códigos QR

Completada funcionalmente. El usuario confirmó la generación y el escaneo. Queda por documentar la matriz de cámaras, dispositivos móviles físicos y salida por altavoces.

- Emisión al confirmar, recuperación de inscripciones anteriores, PNG individual y ZIP por evento.
- Revocación y regeneración, lectura por cámara, imagen o identificador, avisos visuales y sonoros opcionales.
- Verificación en servidor con permisos, aislamiento, auditoría y límites de solicitudes. Ver resultados y límites en PROGRESS.md.

## Fase 8 — Control y gestión de asistencia

Completada funcionalmente. El usuario confirmó entradas y salidas por QR y cálculo correcto del porcentaje. Se conservan los hallazgos de rendimiento y la intermitencia previa de la prueba de revocación en PROGRESS.md.

- Configuración por evento, registro único, entrada y salida, días y sesiones, horarios y mínimo para certificación.
- Registro por QR o manual, exclusión de duplicados, correcciones justificadas, historial, panel automático, indicadores y CSV.
- Verificaciones y límites en PROGRESS.md.

## Fase 9 — Diseño y emisión de certificados personalizados

Completada funcionalmente tras la confirmación manual del usuario. Pendientes conservados en PROGRESS.md.

- Editor visual, imágenes, variables, capas, formatos de página y versiones reutilizables.
- Criterios por evento y tipo, porcentaje calculado por el servidor y excepciones justificadas.
- PDF individual, lotes, ZIP, historial, revocación, reexpedición y verificación local con QR independiente.
- Pruebas, limitaciones y alcance en PROGRESS.md.

## Fase 10 — Comunicaciones y automatización

Completada funcionalmente. Gmail verificado con envío restringido y revocación real.

Buzón local para pruebas automatizadas. SMTP real pendiente.

Correos personalizados por evento desde la cuenta autorizada del organizador de la misma organización. Envío automático del QR al confirmar cada inscripción, reenvío de QR, notificaciones de cancelación y modificación de eventos, envío automático de certificados, historial de envíos, errores y reintentos. Pausar la cola si se revoca la autorización.

Plantillas reutilizables, programación individual y masiva, recepción, confirmación, rechazo, recordatorios, agradecimientos y baja promocional.

## Fase 11 — Estadísticas, indicadores y reportes

Implementación local con panel general, comparación de eventos, análisis de asistencia, formularios, certificación y comunicaciones. Exportaciones filtradas en XLSX, CSV y PDF. La integración no se pudo verificar porque MariaDBEventFlow114 reportó Running sin escuchar en 3307; Playwright y validación manual quedan pendientes. Ver resultados en PROGRESS.md.

## Fases posteriores (requieren autorización antes de iniciar)

13. Preparación controlada para producción.

Dependencias clave: los eventos requieren organización/autorización; formularios preceden inscripciones; inscripciones preceden QR, acreditaciones y certificados; las cuentas de correo requieren autenticación y aislamiento por organización.
