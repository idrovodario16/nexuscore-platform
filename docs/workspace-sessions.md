# Cerrar todas las sesiones propias

Revisión: 2026-12-08. La API se incorporó en PR #12; el control de interfaz descrito aquí está propuesto para revisión.

## Control en Workspace

Junto a **Cerrar sesión**, cualquier cuenta autenticada dispone de **Cerrar todas las sesiones**. La confirmación explica que también cerrará la sesión actual. Cancelarla no envía ninguna solicitud. Al aceptar, ambos controles quedan deshabilitados mientras se completa la petición y no se envían identificadores de usuario ni empresa.

Tras HTTP 204, Workspace vuelve al acceso y confirma el cierre de todas las sesiones. Ante fallo de red, servidor o permisos conserva la pantalla, informa del error y permite reintentar sin anunciar éxito. Si recibe 401, vuelve al acceso indicando expiración. El cierre normal continúa actuando únicamente sobre la sesión actual, sin confirmación adicional.

Este control es propio de la cuenta, no depende de su rol ni de una empresa seleccionada. No permite administrar sesiones de otros usuarios.

## API

`POST /workspace-api/session/logout-all` permite que una cuenta autenticada invalide sus sesiones existentes, incluida la actual. Requiere la cookie vigente `nexus_workspace` y `X-Nexus-Workspace: 1`. El cuerpo se omite o es `{}`; campos como `user_id` y `organization_id` se rechazan con 400. La identidad siempre procede de la sesión, no de parámetros del cliente.

La respuesta es HTTP 204 sin cuerpo, con `Cache-Control: no-store` y la cookie expirada mediante `Max-Age=0`. Las cookies de las otras sesiones de esa cuenta dejan de autorizar solicitudes, aunque los navegadores aún las conserven. Otras cuentas mantienen sus sesiones. La cuenta puede volver a iniciar sesión con sus credenciales; esta acción no cambia la contraseña ni revoca futuros inicios de sesión.

Una sesión ausente, inválida o expirada obtiene 401 sin revocar sesiones. Un marcador de mutación ausente o inválido obtiene 403. El cierre normal de una sola sesión sigue disponible en `/workspace-api/session/logout`.

La capacidad es propia de Core y no requiere Insight. No cambia datos de empresas, operaciones o usuarios, ni el esquema o los eventos de integración. La administración de sesiones ajenas y la recuperación de cuentas permanecen pendientes.

## Criterios verificables

- Pruebas unitarias exigen autenticación y marcador, rechazan identidades suministradas, acotan la revocación al usuario autenticado y comprueban la expiración de cookie.
- La prueba HTTP con PostgreSQL y rol restringido prepara dos sesiones vigentes y una expirada de una cuenta, y una sesión de otra cuenta. Los rechazos no modifican sus registros; la acción válida revoca solo la primera cuenta y las solicitudes posteriores obtienen 401. La otra cuenta mantiene acceso.
- `tests/browser/sessions.spec.mjs` comprueba en escritorio y móvil cancelación sin solicitudes, confirmación, bloqueo de ambos botones durante la espera, petición sin identidad suministrada, retorno al acceso tras 204, fallo de red y errores 500/403 con reintento, expiración 401 y conservación del cierre normal. Las respuestas son ficticias en estos diez casos.
- El recorrido real `members-live.spec.mjs` abre dos contextos de navegador para una cuenta y otro para una cuenta distinta. El control revoca las dos primeras sesiones, el segundo navegador vuelve al acceso al recargar, la otra cuenta conserva acceso y sigue siendo posible un nuevo login. Se verifica PostgreSQL mediante rol restringido en las solicitudes de aplicación, sin interceptarlas.
- Solo se preparan y limpian registros ficticios propios de CI. Para cerrar esta entrega se requieren CI sin omisiones, compilación, revisión e incorporación del PR; no se considera completa la gestión de usuarios.
