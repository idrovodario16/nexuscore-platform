# Rechazo de registros de contraseña dañados

Revisión de esta corrección: 2026-11-30. Propuesta para revisión; no completa la administración de usuarios.

El login de Workspace podía devolver HTTP 500 si un registro de contraseña carecía del separador o tenía un digest de longitud incorrecta. La conversión hexadecimal también toleraba sufijos inválidos y la separación ignoraba segmentos adicionales.

La API valida el formato almacenado antes de comparar: una sal no vacía sin separadores y exactamente 128 caracteres hexadecimales (64 bytes de digest), admitiendo mayúsculas o minúsculas. Los registros ausentes o malformados realizan una derivación ficticia y se rechazan con el mismo HTTP 401 y mensaje `Correo o contraseña incorrectos.` que una contraseña incorrecta. No se crea sesión ni se envía una cookie de autenticación al rechazar.

Los registros válidos conservan su comportamiento. La corrección no modifica hashes existentes, no cambia el formato, el esquema SQL ni la configuración de cookies, y no incorpora recuperación automática de cuentas. La autenticación de Workspace sigue independiente de las claves de integración y de NexusInsight.

## Validación y criterio de cierre

- `api/test/password-fixtures.ts` contiene datos ficticios para ocho formatos malformados: separador ausente, digest vacío/corto/no hexadecimal/de longitud impar, texto adicional, separador extra y sal vacía.
- `api/test/login-records.test.ts` verifica rechazo sin escrituras de sesión ni cookies, compatibilidad de registros válidos y error genérico para cuentas inexistentes o contraseñas incorrectas. La regresión falló antes de corregir.
- `api/test/login-records-http.test.ts` comprueba HTTP 401 sin detalles específicos, ausencia de cookie y cero sesiones para esos registros, además de un login válido que crea una única sesión. CI usa PostgreSQL con rol restringido y solo prepara/limpia sus propias cuentas ficticias.
- Para cerrar la corrección se requieren pruebas y compilación aprobadas, integración PostgreSQL sin omisiones, revisión e incorporación del PR. La administración de empresas, cuentas y membresías y la recuperación de acceso siguen pendientes.
