# Atribución de altas de catálogo

Revisión: 2026-12-02. Propuesta de atribución de creación de productos y clientes; el resto de la auditoría sigue pendiente.

Las altas desde Workspace guardan `created_by` (UUID de la cuenta), `created_by_name` (nombre en el momento del alta) y `created_at` (fecha de PostgreSQL). El controlador obtiene el actor de la sesión que tiene acceso a la empresa. Los campos de atribución no se aceptan en el cuerpo del cliente: los esquemas de entrada continúan siendo estrictos.

La entidad y su atribución se insertan en la misma sentencia y transacción de empresa. Una solicitud rechazada no deja una atribución parcial. Repetir un SKU devuelve el conflicto existente sin reemplazar al creador original; cambios posteriores en el nombre de la cuenta o en el stock no reescriben los datos de creación.

`GET /workspace-api/organizations/{organization}/business` incluye esos tres campos en cada producto y cliente. Los registros previos, o insertados directamente sin atribución, mantienen los tres valores en null. La migración no deduce autores ni fechas históricas. La interfaz no muestra aún estos campos.

## Migración y límites

`005_catalog_creation_actor.sql` añade columnas opcionales y una restricción que exige atribución completa o completamente desconocida. Las referencias a `workspace_users` conservan la identidad del creador; el borrado físico de un usuario referenciado queda impedido. La futura desactivación de cuentas y su política de retención requieren un flujo administrativo propio.

Se mantienen las políticas RLS y los permisos existentes de las tablas. Los miembros autorizados de una empresa pueden consultar el catálogo de esa empresa. No se añade acceso a datos de otra empresa, no se alteran los eventos v1 ni se requiere Insight.

Esta entrega registra la atribución de alta. Siguen pendientes una bitácora inmutable, auditoría de cambios, permisos de consulta específicos, cobertura de otras entidades y controles de interfaz. La actualización de esquema se entrega para revisión; no se aplica automáticamente a bases existentes durante esta tarea.

## Criterios verificables

- HTTP con PostgreSQL y rol restringido crea productos/clientes con actor de sesión y fecha válida, sin cambiar la respuesta de creación `{id}`.
- Se rechazan actor/fecha suministrados por el cliente y solicitudes de otra empresa.
- Datos sin atribución permanecen desconocidos; renombrar una cuenta, duplicar SKU o recibir stock no reescribe el alta.
- La base rechaza atribuciones parciales sin crear filas. Otra empresa conserva sus datos independientes.
- CI comprueba migración y repetición segura, pruebas, compilaciones y contenedores. La prueba prepara y limpia solo sus propios registros ficticios. La incorporación del PR requiere revisión humana.
