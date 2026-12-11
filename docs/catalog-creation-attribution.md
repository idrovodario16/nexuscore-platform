# Atribución de altas de catálogo

Revisión: 2026-12-11. La atribución de API se incorporó en PR #13; su visualización en Workspace está propuesta para revisión. El resto de la auditoría sigue pendiente.

Las altas desde Workspace guardan `created_by` (UUID de la cuenta), `created_by_name` (nombre en el momento del alta) y `created_at` (fecha de PostgreSQL). El controlador obtiene el actor de la sesión que tiene acceso a la empresa. Los campos de atribución no se aceptan en el cuerpo del cliente: los esquemas de entrada continúan siendo estrictos.

La entidad y su atribución se insertan en la misma sentencia y transacción de empresa. Una solicitud rechazada no deja una atribución parcial. Repetir un SKU devuelve el conflicto existente sin reemplazar al creador original; cambios posteriores en el nombre de la cuenta o en el stock no reescriben los datos de creación.

`GET /workspace-api/organizations/{organization}/business` incluye esos tres campos en cada producto y cliente. Los registros previos, o insertados directamente sin atribución, mantienen los tres valores en null. La migración no deduce autores ni fechas históricas.

## Consulta en Workspace

Inventario y Clientes muestran la atribución debajo del nombre: **Alta: nombre guardado** y la fecha/hora en la zona del navegador. El elemento `time` conserva la fecha original de la API en `datetime`. Se utiliza el nombre registrado al crear, no el nombre actual de la sesión o del usuario; renombrar una cuenta no cambia lo mostrado para sus altas anteriores.

Si faltan campos de atribución, son null o la fecha no se puede interpretar, se muestra **Alta sin registro**. No se sustituyen por el usuario conectado, una fecha actual, 1970 ni una fecha inválida. Los datos siguen siendo de solo lectura: los formularios envían únicamente los campos de producto o cliente que ya admitía la API.

La visualización no añade permisos ni expone más campos: la API ya entrega esos datos a los miembros autorizados de la empresa. Al cambiar de empresa, Workspace desmonta el catálogo anterior; las pruebas cubren carga, error y reintento sin mostrar atribución de la empresa previa. No se añaden columnas que ensanchen las tablas.

## Migración y límites

`005_catalog_creation_actor.sql` añade columnas opcionales y una restricción que exige atribución completa o completamente desconocida. Las referencias a `workspace_users` conservan la identidad del creador; el borrado físico de un usuario referenciado queda impedido. La futura desactivación de cuentas y su política de retención requieren un flujo administrativo propio.

Se mantienen las políticas RLS y los permisos existentes de las tablas. Los miembros autorizados de una empresa pueden consultar el catálogo de esa empresa. No se añade acceso a datos de otra empresa, no se alteran los eventos v1 ni se requiere Insight.

Esta entrega registra y propone mostrar la atribución de alta. Siguen pendientes una bitácora inmutable, auditoría de cambios, permisos de consulta específicos y cobertura de otras entidades. La visualización utiliza el esquema incorporado y no añade migraciones ni aplica cambios a bases existentes durante esta tarea.

## Criterios verificables

- HTTP con PostgreSQL y rol restringido crea productos/clientes con actor de sesión y fecha válida, sin cambiar la respuesta de creación `{id}`.
- Se rechazan actor/fecha suministrados por el cliente y solicitudes de otra empresa.
- Datos sin atribución permanecen desconocidos; renombrar una cuenta, duplicar SKU o recibir stock no reescribe el alta.
- La base rechaza atribuciones parciales sin crear filas. Otra empresa conserva sus datos independientes.
- `tests/browser/catalog-attribution.spec.mjs` verifica tres recorridos en escritorio/móvil: autor guardado, hora local, históricos/fechas inválidas sin datos inventados, creación sin enviar atribución y cambio de empresa con carga/error/reintento.
- El recorrido real de navegador utiliza `catalog-live-flow.mjs`: crea producto y cliente con la sesión autenticada, compara la fecha y autor con PostgreSQL, renombra la cuenta y conserva el nombre original; cambia a otra empresa con los mismos UUID de entidades y comprueba su propia atribución. Solo prepara y limpia los registros ficticios de ese escenario y restaura el nombre de su cuenta de prueba.
- CI comprueba migración y repetición segura, pruebas, compilaciones y contenedores. La prueba prepara y limpia solo sus propios registros ficticios. La incorporación del PR requiere revisión humana.
