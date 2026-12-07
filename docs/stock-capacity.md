# Capacidad de existencias

El inventario de Workspace utiliza `integer` de PostgreSQL y admite entre 0 y 2147483647 unidades por producto. El máximo es la capacidad del almacenamiento actual, no un cupo comercial configurable. [Referencia de PostgreSQL 16](https://www.postgresql.org/docs/16/datatype-numeric.html).

## Comportamiento propuesto

- `POST /workspace-api/organizations/{organization}/business/receipts`: mantiene el límite de 1 a 100000 unidades por entrada. Si la suma supera la capacidad, responde HTTP 409 con un mensaje de producto no disponible o capacidad insuficiente, sin modificar existencias ni registrar movimiento. Producto inexistente o ajeno conserva el rechazo genérico; no revela inventario de otra empresa. Alcanzar exactamente el máximo sigue permitido.
- `PATCH /workspace-api/organizations/{organization}/shipments/{id}` con estado `cancelled`: si reponer alguna línea de una venta pendiente excede la capacidad, devuelve HTTP 409. La transacción revierte todas las líneas, los movimientos y la marca de cancelación; despacho, revisión, historial y outbox permanecen intactos. Cuando vuelve a haber espacio, se puede reintentar con la revisión vigente. Se mantienen las restricciones previas de rol, estado y cobro.

Antes, ambos caminos podían provocar un error SQL de desbordamiento y HTTP 500. La corrección comprueba capacidad en el propio UPDATE y, al cancelar, exige reponer todas las líneas antes de confirmar. El bloqueo por empresa existente sigue serializando las operaciones comerciales. No se cambian tablas, migraciones, cantidades del contrato de eventos v1 ni dependencias con Insight.

## Criterios verificables

`api/test/stock-capacity.test.ts` utiliza PostgreSQL con rol restringido y solo datos ficticios propios. Comprueba dos entradas concurrentes para la última unidad (una 201, otra 409), entrada de 100000 con capacidad exacta, rechazo sin efectos al superar el máximo, validación previa de cantidades y producto inexistente. Una venta de dos productos demuestra rollback completo si una línea no cabe; al liberar capacidad, la cancelación repone ambas líneas y avanza la revisión una sola vez. Un producto de otra empresa con el mismo UUID permanece intacto.

El criterio requiere esta integración y CI aprobadas, además de incorporación revisada. Las pruebas omitidas localmente no acreditan la integración. El sistema sigue teniendo requisitos pendientes de administración, configuración, auditoría e integración; este cambio no amplía la capacidad del almacenamiento ni automatiza ajustes de inventario.
