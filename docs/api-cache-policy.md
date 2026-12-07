# Caché de la API de integración

Las respuestas exitosas y los errores controlados bajo `/v1` incluyen `Cache-Control: no-store`. La política se aplica antes de devolver datos o rechazos al cliente, incluidos 401/403, validación y rutas inexistentes. Así se indica a las cachés HTTP conformes que no almacenen nuevas respuestas de negocio ni sus errores. La descripción OpenAPI documenta la cabecera.

El comportamiento anterior no declaraba una política explícita para las respuestas v1. El uso de Authorization ya restringe cachés compartidas, pero no sustituye una instrucción de no almacenar también en cachés privadas. Ver [RFC 9111, sección 5.2.2.5](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.5).

La cabecera no borra respuestas almacenadas anteriormente, no cambia localStorage de las demos y no sustituye autorización ni TLS. No se certifica el comportamiento de proxies externos, cachés que ignoran HTTP o páginas que hayan conservado datos por su cuenta. La cobertura corresponde a respuestas de aplicación exitosas y errores controlados; no acredita errores generados fuera de la aplicación.

`/health` conserva su política previa y `/ready` sigue enviando no-store. El prefijo es delimitado: `/v10` no pertenece a `/v1`. No cambian cuerpos, estados, permisos, esquemas de eventos v1, persistencia ni dependencias con el otro producto.

## Criterios verificables

`api/test/cache-control.test.ts` usa PostgreSQL con rol restringido: listados y eventos, creación/cambio, conflicto de revisión, validación, autenticación, empresa distinta y ruta inexistente. Después de actualizar lee la revisión 2 y comprueba que Workspace mantiene su política previa.

El criterio requiere las regresiones HTTP y CI aprobadas, más incorporación revisada. Las pruebas con PostgreSQL omitidas localmente no acreditan la integración. La conexión de la interfaz de Insight, la gestión completa de empresas/usuarios y las demás filas pendientes de la hoja de ruta siguen sin completarse.
