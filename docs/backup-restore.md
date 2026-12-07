# Ensayo de recuperación de NexusCore

## Alcance

`api/test/backup-restore.test.ts` propone un ensayo en CI con PostgreSQL 16. Crea dos bases nuevas desechables en el servicio de CI y migra la primera. La conexión `DATABASE_URL` sirve para crearlas y retirarlas: no se copia ni restaura su base original. Solo se generan datos ficticios.

Dos empresas reciben usuarios, membresías, sesiones, productos con el mismo UUID y precios diferentes, clientes, entradas, ventas cobradas y despachos en tránsito. Se ejercitan repositorios comerciales y sus transacciones para producir historial y outbox reales. El ensayo hace una copia custom con `pg_dump` y la recupera con `pg_restore --exit-on-error --no-owner --no-acl`, usando los clientes del propio contenedor PostgreSQL 16.

Se comparan todas las filas de todas las tablas públicas, incluidas sesiones, contraseñas ficticias, historial, outbox y ledger de migraciones. Se repite el migrador contra la base recuperada para comprobar que no reaplica DDL ya registrado. Después se provisionan permisos con `api/scripts/runtime-role.sql` y se verifica RLS con `nexus_core_runtime`: cada empresa conserva sus productos, importes, ventas y revisiones; las consultas sin contexto o con una empresa ajena no obtienen datos comerciales. Finalmente se realizan nuevas escrituras para verificar que las secuencias de inventario y outbox continuaron después de las restauradas.

## Ejecución y criterios

CI activa `RUN_BACKUP_RESTORE=1` y pasa `PG_CONTAINER` con el identificador del servicio desechable. El ensayo requiere Docker y una cuenta administradora de prueba con permiso de crear bases. Sin esa opción la prueba queda omitida de forma explícita. No ejecutarlo en infraestructura de producción. No publica el archivo de copia como artefacto; retira únicamente las bases y el directorio temporal creados en esa ejecución.

El criterio requiere copia/restauración, igualdad completa, ledger, datos comerciales, aislamiento y nuevas escrituras con secuencias correctas, además de CI aprobada e incorporación revisada. El tiempo del registro mide desde el inicio de la copia hasta la última comprobación sintética; no acredita un RTO operativo.

## Procedimiento para una recuperación autorizada

1. Identificar origen, versión, volumen, responsable y objetivo de recuperación. La cuenta runtime está sujeta a RLS y no sirve para una copia completa multiempresa. Utilizar una cuenta de respaldo autorizada; administrar roles, claves de integración y archivos de configuración por separado.
2. Generar una copia custom con un cliente compatible. Almacenarla cifrada fuera del servidor de origen con integridad, acceso limitado y retención definida. Emplear archivos de conexión protegidos; no incluir credenciales en comandos, repositorio ni registros. Las copias contienen datos personales, hashes de contraseña y sesiones: necesitan la misma protección que la base.
3. Preparar un servidor aislado sin tráfico, jobs ni relay, de versión compatible. Crear una base vacía con nombre nuevo; restaurar con `pg_restore --exit-on-error --no-owner --no-acl`. Ante cualquier fallo detener la recuperación; no declarar éxito ni habilitar tráfico. No usar `--clean` sobre bases existentes.
4. Ejecutar el migrador, configurar propietario y aplicar `api/scripts/runtime-role.sql` con la cuenta de administración. La restauración sin ACL exige reprovisionar permisos. Arrancar la API con rol restringido y `REQUIRE_DATABASE_ISOLATION=1`. Comparar manifiesto de datos, historial, ventas/cobros, stock, revisiones y secuencias; verificar aislamiento y estado de la outbox antes de cualquier reanudación del relay.
5. Considerar explícitamente las sesiones recuperadas: antes de habilitar acceso, decidir su invalidación y el tratamiento de credenciales según el incidente. La prueba conserva sesiones para comprobar integridad; eso no autoriza a reutilizarlas en una recuperación operativa.
6. Registrar antigüedad de la copia y pérdida potencial (RPO), tiempo hasta superar comprobaciones (RTO), errores y evidencia sin datos sensibles. La reanudación, el cambio de destino y las acciones sobre sesiones requieren una decisión humana posterior.

## Pendiente

No hay copias operativas programadas ni recuperación de producción certificada. Faltan almacenamiento externo cifrado, retención/alertas, servidor independiente con roles propios, volumen representativo, procedimiento de credenciales/sesiones validado y RPO/RTO acordados y medidos. El ensayo mantiene Core independiente de Insight; cada producto conserva su propia base y sus propias verificaciones.

Referencias: [pg_dump PostgreSQL 16](https://www.postgresql.org/docs/16/app-pgdump.html) y [pg_restore PostgreSQL 16](https://www.postgresql.org/docs/16/app-pgrestore.html).
