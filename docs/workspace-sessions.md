# Cerrar todas las sesiones propias

Revisión: 2026-12-01. Capacidad de API propuesta; el control correspondiente en la interfaz sigue pendiente.

`POST /workspace-api/session/logout-all` permite que una cuenta autenticada invalide sus sesiones existentes, incluida la actual. Requiere la cookie vigente `nexus_workspace` y `X-Nexus-Workspace: 1`. El cuerpo se omite o es `{}`; campos como `user_id` y `organization_id` se rechazan con 400. La identidad siempre procede de la sesión, no de parámetros del cliente.

La respuesta es HTTP 204 sin cuerpo, con `Cache-Control: no-store` y la cookie expirada mediante `Max-Age=0`. Las cookies de las otras sesiones de esa cuenta dejan de autorizar solicitudes, aunque los navegadores aún las conserven. Otras cuentas mantienen sus sesiones. La cuenta puede volver a iniciar sesión con sus credenciales; esta acción no cambia la contraseña ni revoca futuros inicios de sesión.

Una sesión ausente, inválida o expirada obtiene 401 sin revocar sesiones. Un marcador de mutación ausente o inválido obtiene 403. El cierre normal de una sola sesión sigue disponible en `/workspace-api/session/logout`.

La capacidad es propia de Core y no requiere Insight. No cambia datos de empresas, operaciones o usuarios, ni el esquema o los eventos de integración. La administración de sesiones ajenas, la recuperación de cuentas y los controles de interfaz permanecen pendientes.

## Criterios verificables

- Pruebas unitarias exigen autenticación y marcador, rechazan identidades suministradas, acotan la revocación al usuario autenticado y comprueban la expiración de cookie.
- La prueba HTTP con PostgreSQL y rol restringido prepara dos sesiones vigentes y una expirada de una cuenta, y una sesión de otra cuenta. Los rechazos no modifican sus registros; la acción válida revoca solo la primera cuenta y las solicitudes posteriores obtienen 401. La otra cuenta mantiene acceso.
- Solo se preparan y limpian registros ficticios propios de CI. Para cerrar esta entrega se requieren CI sin omisiones, compilación, revisión e incorporación del PR; no se considera completa la gestión de usuarios.
