# Buscar usuarios dentro de una empresa

## Alcance propuesto

En **Usuarios**, administración puede buscar por nombre o correo. El filtro se aplica al pulsar **Buscar** o Enter, sin distinguir mayúsculas y con los espacios exteriores recortados. Buscar o **Limpiar búsqueda** vuelve a la primera página; las páginas siguientes mantienen el filtro. Repetir la misma búsqueda o actualizar consulta de nuevo el servidor. Si no hay coincidencias, se indica sin conservar filas anteriores.

El filtro y su borrador se reinician al cambiar de empresa. Las consultas pendientes se cancelan y una respuesta tardía no puede reemplazar los datos de la nueva empresa. Un error oculta las filas anteriores y permite reintentar con el mismo criterio. Los controles son utilizables en escritorio y móvil.

## API

`GET /workspace-api/organizations/{organization}/members` admite el parámetro opcional `search`, texto de hasta 120 caracteres antes de recortar espacios. Omitido, vacío o con espacios dentro de ese límite conserva el listado completo de la empresa. Parámetros repetidos, valores no textuales o longitud excesiva se rechazan con 400. `offset` conserva su rango y la página sigue siendo de 25 elementos, ordenados por nombre e id.

La respuesta mantiene `items`, `total` y `page_size`; `total` cuenta las coincidencias, incluso cuando offset supera su final. La coincidencia es una subcadena literal del nombre o correo: `%`, `_` y comillas no son patrones ni instrucciones SQL. No se eliminan acentos ni se ofrece búsqueda aproximada. Las consultas parametrizadas aplican el filtro después de limitar las membresías a la empresa solicitada.

Se mantienen sesión vigente, rol admin en esa empresa, comprobación de permisos en cada solicitud, campos limitados y `Cache-Control: no-store`. Buscar un correo de otra empresa no permite descubrir su cuenta si no tiene membresía en la empresa consultada. El administrador de otra empresa, un operador o supervisor conserva HTTP 403.

## Criterios verificables

- `api/test/members.test.ts` rechaza búsqueda demasiado larga (también solo espacios), repetida o no textual antes de consultar el directorio.
- `api/test/members-http.test.ts` verifica con PostgreSQL y rol restringido 26 coincidencias en páginas 25/1, nombre y correo sin distinción de mayúsculas, espacios, filtro literal, texto parecido a inyección sin efectos, ausencia de coincidencias de otra empresa, offset vacío con total filtrado y rechazos de permisos.
- `tests/browser/members-search.spec.mjs` cubre tres recorridos en escritorio/móvil: paginación y limpieza, errores/reintento y repetición, cambio de empresa con cancelación y respuesta antigua descartada.
- El recorrido real `members-live.spec.mjs` busca por correo desde el navegador y limpia el filtro contra Vite → NestJS → PostgreSQL sin interceptar respuestas.

Se requieren CI aprobada e incorporación revisada. Esta consulta no crea, desactiva ni cambia roles de usuarios o empresas. La administración completa, OIDC y el resto de requisitos pendientes siguen abiertos. No hay migraciones, cambios de eventos compartidos ni dependencia de Insight.
