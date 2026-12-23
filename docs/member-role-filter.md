# Consulta de usuarios por rol en la API

Un administrador con sesión vigente puede consultar:

```http
GET /workspace-api/organizations/{organization}/members?role=operator&search=equipo&offset=25
```

`role` es opcional y admite exactamente `admin`, `supervisor` u `operator`. Omitirlo conserva el comportamiento anterior. Valores vacíos, desconocidos o repetidos devuelven 400. El filtro describe la membresía del usuario listado en esa empresa, sin conceder permisos al solicitante ni cambiar membresías.

El rol se combina con la búsqueda literal sin distinción de mayúsculas sobre nombre/correo antes de contar y paginar. El orden sigue siendo nombre/id; cada página contiene hasta 25 usuarios y un offset vacío conserva el total filtrado. Una cuenta puede ser admin en una empresa y operador en otra: se utiliza siempre el rol de la empresa consultada.

La sesión y administración se comprueban de nuevo en cada solicitud. Sin sesión responde 401; sin membresía administrativa vigente en esa empresa, 403. Las respuestas siguen incluyendo `Cache-Control: no-store`. Se conservan únicamente los campos id, nombre, correo y rol.

## Criterios verificables

- Los tres roles y la consulta sin rol mantienen sus resultados esperados.
- Búsqueda y rol se combinan; 26 operadores producen páginas de 25/1 sin duplicados y con total 26; filtros sin coincidencia y offset posterior conservan el total correspondiente.
- La misma cuenta con roles diferentes se clasifica por empresa; un filtro nunca eleva permisos.
- Rol inválido/repetido se rechaza; pérdida de administración con la misma sesión impide consultar.
- OpenAPI coincide; pruebas unitarias y HTTP con PostgreSQL restringido, build y CI pasan; incorporación revisada.

Esta entrega incorpora únicamente el filtro API. El control visual, altas/bajas de usuarios/empresas, asignación de membresías y auditoría administrativa completa siguen pendientes. No requiere migración, no cambia eventos v1 y no depende de Insight.
