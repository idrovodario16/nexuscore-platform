# Requisitos, alcance y backlog

## Objetivo y actores
Demostrar competencias de desarrollo Full Stack, modelado de procesos y backend TypeScript en una solución multisectorial. Actores: visitante de portafolio, operador demo, analista e integrador técnico. Workspace autoriza membresías por empresa y la API v1 admite credenciales por empresa. Cada producto conserva su propia base y puede funcionar de forma independiente.

## Requisitos funcionales implementados
| ID | Requisito | Criterio de aceptación |
| --- | --- | --- |
| RF01 | Muestra autónoma | Abre sin el otro producto y muestra 24 operaciones ficticias |
| RF02 | Crear operación | Valida título, sector y centavos; inicia pending/revisión 1 |
| RF03 | Ciclo de estados | Terminales no se reabren; revisión esperada desactualizada da 409 |
| RF04 | Filtrado y métricas demo | Sector, estado, mes y texto recalculan resultados |
| RF05 | Interoperabilidad | JSON v1 válido transporta instantáneas entre productos |
| RF06 | Persistencia y autonomía API | PostgreSQL propio; arranca sin el otro producto |

## No funcionales
Validación de entradas; secretos fuera del frontend; queries parametrizadas; límites de lotes; control de organización; código separado por responsabilidad; pruebas automatizadas y build reproducible con locks; diseño responsive y etiquetas accesibles. No se han certificado un SLA, carga máxima, WCAG completa ni rendimiento de producción.

## Hoja de ruta verificable

Revisión: 2026-11-28. El estado distingue implementaciones parciales y propuestas sin fusionar. Una prueba omitida no satisface el criterio correspondiente; no se considera completo el sistema mientras haya requisitos pendientes o validaciones fallidas.

| Prioridad | Historia | Estado observado | Terminado cuando… |
| --- | --- | --- | --- |
| P0 | Recarga vigente de despachos e historial | Propuesta el 2026-12-17; recorrido real añadido el 2026-12-19; reapertura corregida el 2026-12-21 | Cambio confirmado o conflicto 409 oculta instantáneas anteriores hasta recibir nuevas lecturas del listado y del historial; abrir de nuevo el historial descarta su respuesta anterior y consulta otra vez; indicadores sin cifras antiguas; fallo de lectura y reintento no repiten escritura; diez casos escritorio/móvil y recorrido con NestJS/PostgreSQL restringido verifican reapertura sin escrituras, actor, revisiones, outbox, rechazo de revisión vieja y acceso cruzado; build, CI e incorporación revisada. Auditoría completa y otros recorridos operativos siguen pendientes |
| P0 | Vista de usuarios por empresa | Incorporada en Core PR #10; lectura únicamente | Admin accede a Usuarios con páginas 25/3, estados de carga/error y sesión expirada; cambio de empresa cancela y oculta datos anteriores; navegación de otros roles bloqueada; Chromium escritorio/móvil y CI aprobados, incorporación revisada |
| P0 | Navegador de usuarios con backend real | Incorporado en Core PR #10; CI aprobada | Chromium inicia sesión y consulta por Vite/NestJS/PostgreSQL con rol restringido; prueba acceso por empresa, pérdida de privilegios, expiración y logout sin respuestas simuladas; limpia sus propios datos ficticios; CI aprobada e incorporación revisada |
| P0 | Consulta de usuarios por empresa | API incorporada en Core PR #9; CI aprobada | Solo admin de esa empresa obtiene miembros/roles, sin datos de contraseña o sesión; paginación estable de 25; permisos vigentes, expiración y aislamiento probados con rol restringido; CI aprobada e incorporación revisada |
| P0 | Búsqueda administrativa de usuarios | Propuesta el 2026-12-12 | Nombre/correo con coincidencia literal sin distinción de mayúsculas; total y paginación filtrados; buscar/limpiar reinicia página y cambiar de empresa borra filtro/descarta consultas antiguas; caracteres especiales, límites y aislamiento probados con PostgreSQL restringido; escritorio/móvil, CI e incorporación revisada. [Criterios](member-search.md) |
| P0 | Reintentos de ventas | Incorporado en Core PR #8; CI aprobada | Mismo identificador y contenido equivalente devuelve la venta original; cambios de cliente, productos o cantidades dan 409 sin escrituras; UUID equivalentes y orden de líneas no afectan; pruebas de repositorio y HTTP con rol restringido, CI aprobada e incorporación revisada |
| P0 | Guardado comercial y recarga posterior | Corrección propuesta el 2026-12-14 | Un POST confirmado conserva el mensaje de guardado y limpia el formulario aunque falle el GET posterior; datos anteriores ocultos y recarga solo de lectura; venta nueva con identidad nueva; sin falso éxito ante POST rechazado; escritorio/móvil y PostgreSQL restringido, CI aprobados e incorporación revisada. Idempotencia de entradas ante respuesta perdida sigue pendiente. [Criterios](confirmed-business-refresh.md) |
| P0 | Fechas con zona horaria en demos | Core PR #6 e Insight PR #5 incorporados; CI aprobada | UTC y offsets positivos/negativos se importan en los tres campos sin cambiar el texto; exportar/reimportar conserva revisión y unicidad; fechas sin zona o inválidas se rechazan sin modificar el estado; pruebas y build aprobados |
| P0 | Escrituras serializadas por empresa | Incorporado en [PR #3](https://github.com/idrovodario16/nexuscore-platform/pull/3), CI aprobada | CI con PostgreSQL y rol restringido aprueba exclusión entre mayúsculas/minúsculas, independencia de otra empresa y liberación en commit/rollback |
| P0 | Validación de productos repetidos en ventas | Incorporado en PR #5; CI aprobada | Pruebas unitarias rechazan duplicados en ambos órdenes y aceptan productos distintos; HTTP devuelve 400 sin cambiar stock, ventas, líneas, movimientos, operaciones, historial ni outbox |
| P0 | Identidad de operaciones importadas | Incorporado en Core PR #4 e Insight PR #3; CI aprobada | UUID equivalentes no duplican filas ni métricas, se conserva la revisión mayor y empresas distintas siguen separadas; pruebas y build aprobados |
| P0 | Dependencias de desarrollo | Aviso GHSA-fc5q-39xc-vjpf retirado el 18/11; npm audit web sin alertas el 19/11, sin cambiar paquetes | Revalidar avisos vigentes y compatibilidad antes de actualizar; conservar locks reproducibles y pruebas/build aprobados |
| P0 | Administración de empresas y usuarios | Sesiones, membresías, roles, API y vista de lectura incorporados; búsqueda propuesta; gestión pendiente | Administrador crea/desactiva usuarios y empresas, asigna/revoca membresías; pruebas impiden acceso cruzado y verifican revocación de sesiones |
| P0 | Identidad OIDC y RBAC | Pendiente; credenciales locales y de integración disponibles | Operador/analista/admin autorizados por claims y tenant; pruebas de expiración y revocación aprobadas |
| P0 | Login ante registros de contraseña dañados | Corrección propuesta; revisión 2026-11-30 | Ocho formatos malformados devuelven 401 genérico sin crear sesión/cookie; registros válidos conservan compatibilidad; regresión, HTTP con PostgreSQL restringido y CI aprobados, incorporación revisada; ver [criterios](workspace-login.md) |
| P0 | Insight conectado al backend | Demo e ingestión API disponibles; interfaz conectada pendiente | Modos demo/API explícitos, paginación y errores visibles, E2E de consulta e ingestión contra la API de Insight |
| P0 | Aislamiento PostgreSQL en ambos productos | Fases 1/2 incorporadas en main de ambos productos; CI aprobada | Cada producto valida con rol restringido lecturas/escrituras cruzadas, reutilización de conexiones y rollback; revisión e incorporación de cambios según decisión humana |
| P0 | Auditoría de actor | Historial de despachos y movimientos de inventario parcial | Altas/cambios de empresas, usuarios, módulos, productos, clientes y cobros persisten actor, fecha y trazabilidad; pruebas de cobertura y permisos |
| P0 | Cierre de todas las sesiones propias | API incorporada en PR #12; control de interfaz propuesto el 2026-12-08 | Confirmación cancelable sin solicitud, bloqueo durante espera, 204 vuelve al acceso y confirma cierre; errores permiten reintentar sin falso éxito y 401 vuelve al acceso; navegador real revoca dos sesiones propias sin afectar otra cuenta; nuevo login funciona; pruebas escritorio/móvil, PostgreSQL restringido y CI aprobados, incorporación revisada; [criterios](workspace-sessions.md) |
| P1 | Módulos configurables | Pendiente | Configuración persistente por empresa; módulos deshabilitados bloqueados también en API y probados por rol |
| P0 | Atribución de altas de catálogo | API incorporada en PR #13; visualización propuesta el 2026-12-11 | Inventario/Clientes muestran nombre guardado y fecha local; históricos o datos incompletos no inventan atribución; renombrar cuenta conserva el alta; cambio de empresa sin datos anteriores; creación no envía actor/fecha; escritorio/móvil y recorrido real con PostgreSQL restringido, CI aprobados e incorporación revisada; auditoría completa pendiente; [criterios](catalog-creation-attribution.md) |
| P1 | Configuración multisectorial | Tres sectores fijos de ejemplo | Plantillas versionadas por empresa, validación en API y migración probada sin duplicar lógica de negocio |
| P1 | Sincronización de eventos comerciales | Outbox de operaciones disponible; relay externo; cobertura comercial parcial | Prueba Core → Insight de venta, cobro y cancelación con reintentos, duplicados y revisiones fuera de orden, manteniendo inicio independiente |
| P1 | Copias de seguridad | Ensayo sintético Core propuesto el 2026-12-05; recuperación operativa pendiente | CI restaura copia lógica en una base nueva con igualdad de todas las tablas, ledger, RLS y secuencias tras nuevas escrituras; incorporación revisada. Para recuperación operativa: almacenamiento/retención, servidor independiente, gestión de sesiones y RPO/RTO con volumen representativo. [Procedimiento y límites](backup-restore.md) |
| P1 | Disponibilidad de PostgreSQL | Core PR #7 e Insight PR #6 incorporados; CI aprobada | `/ready` público consulta la base en cada solicitud; 200/503 genérico sin caché; fallo/recuperación y HTTP probados con rol restringido; `/health` permanece independiente; CI aprobada e incorporación revisada |
| P1 | Monitoreo del relay y servicios | Salud y disponibilidad de base incorporadas; alertas y métricas pendientes | Pruebas verifican métricas de lag, fallos, reintentos, alertas y cola de errores |
| P1 | Importación CSV analítica | Pendiente | Mapeo de columnas, validación y reporte de errores probados |
| P0 | Desbordamiento de existencias | Corrección propuesta el 2026-12-04 | Entradas y cancelaciones que excedan 2147483647 devuelven 409 sin efectos parciales; máximo exacto, concurrencia, rollback multilínea, reintento y aislamiento probados con PostgreSQL restringido; CI aprobada e incorporación revisada. [Criterios](stock-capacity.md) |
| P2 | Análisis temporal y anomalías | Pendiente | Métricas explicables verificadas contra datasets conocidos |
| P2 | Extracción de microservicios | Pendiente de necesidad demostrada | Decisión soportada por carga o autonomía de equipos |
| P0 | Caché de integración por empresa | Corrección propuesta el 2026-12-07 | Éxitos y errores controlados v1 incluyen no-store; lecturas sucesivas, denegaciones, validación y rutas inexistentes probadas; health/ready conservan su política; CI aprobada e incorporación revisada. [Alcance](api-cache-policy.md) |

Las filas parciales no anuncian sus criterios pendientes como terminados. Las pruebas de seguridad, recuperación, carga y accesibilidad integral siguen pendientes.

La retirada del [aviso de picomatch](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) explica el cambio respecto a la auditoría del 18/11. Cero avisos en npm audit no certifica la seguridad del sistema ni sustituye las validaciones pendientes.
