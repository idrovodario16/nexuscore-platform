# Operaciones confirmadas y recarga del listado

## Fallo corregido en esta propuesta

Workspace trataba el POST comercial y el GET posterior de actualización como una sola operación. Si el POST se confirmaba y después fallaba el GET, no mostraba el mensaje de guardado ni limpiaba el formulario. Repetir una entrada de inventario podía sumar unidades otra vez; una venta podía conservar indebidamente su identificador de reintento.

Ahora se registra la confirmación del POST antes de recargar: se conserva el mensaje de guardado, se limpia el formulario y, para una venta confirmada, se libera la identidad de reintento y se reinician las líneas. Si falla la consulta posterior, se ocultan los datos/formularios anteriores y se indica: **La operación se guardó, pero no se pudo actualizar el listado. Usa «Recargar datos» para consultar el estado actual.**

**Recargar datos** solo vuelve a consultar. No repite el POST confirmado. Una vez recuperada la lectura, se muestran los datos actuales y un formulario limpio. Si la lectura devuelve 401, se aplica el retorno al acceso por sesión expirada.

## Límites

Si el POST falla o su respuesta no confirma el guardado, se conserva el manejo anterior: no se anuncia éxito y el formulario permite resolver el error. La corrección no supone que cualquier fallo de red significa que no se escribió: un POST sin confirmación sigue teniendo resultado incierto. No añade idempotencia a entradas o clientes ni garantiza exactamente una escritura ante pérdidas de respuesta; esa protección requiere otra entrega.

Las ventas mantienen su mecanismo de reintento existente mientras el resultado del POST no se conozca. Tras una confirmación, un pedido nuevo utiliza otra identidad. No se cambian API, contratos de eventos, permisos, base de datos ni dependencias con Insight.

## Criterios verificables

- `tests/browser/business-refresh.spec.mjs` cubre cuatro recorridos en escritorio/móvil (ocho casos): entrada confirmada con lectura fallida HTTP 500 o fallo de red; rechazo del POST sin falso éxito ni pérdida del formulario; venta confirmada con recarga fallida y pedido posterior con identidad nueva. Reintentar la lectura no emite otro POST.
- El escenario real llama a `business-refresh-live-flow.mjs`. La entrada llega a NestJS/PostgreSQL con rol restringido; solo se simula un fallo en la respuesta de lectura posterior. PostgreSQL debe conservar tres unidades y un único movimiento. Al recargar, la lectura vuelve al backend real y no se genera otro POST ni otro movimiento. El escenario prepara y limpia únicamente su producto y movimientos ficticios.
- Se requieren compilaciones, regresiones y CI sin fallos ni omisiones, además de incorporación revisada. La administración completa y la sincronización comercial integral siguen pendientes.
