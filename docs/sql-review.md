# Revisión del SQL del plan (Sprint 1)

La migración `supabase/migrations/20261202000000_sprint1_core_schema.sql` parte del DDL del plan y corrige lo siguiente.
`supabase/tests/rls_isolation.sql` verifica el aislamiento entre tenants.

## Huecos de seguridad (RLS)

| # | Problema en el plan | Corrección |
|---|---|---|
| 1 | `Public Read Active Staff` hacía SELECT público sobre toda `tenant_members`: exponía email, teléfono, `commission_rate` y `user_id` de todos los tenants. | Se elimina. Vista `public_staff` con solo `id`, `tenant_id`, `full_name`. |
| 2 | `Public Read Time Blocks` (`USING (true)`): filtraba motivos privados de todos los tenants. | `time_blocks` solo para el tenant autenticado. La disponibilidad pública sale de `public_busy_intervals()`, que devuelve solo rangos ocupados (máx. 31 días). |
| 3 | `Public Insert Customers` (`WITH CHECK (true)`) y `Public Insert Appointments`: anon podía crear clientes y citas en cualquier tenant, con `total_price` arbitrario, y spamear. | Se eliminan. La reserva pública se hará en Sprint 2 con una función/Server Action que valide servicio, precio y slot, con rate limit. |
| 4 | `tenants` tenía RLS sin ninguna política: el proxy (anon) no podía resolver el tenant. | Función `resolve_tenant(slug, domain)` (SECURITY DEFINER) que devuelve solo branding. `features` y suscripción interna no se exponen. |
| 5 | `tenant_members` no tenía políticas de administración. | Lectura para el tenant; escritura solo `owner`, con `WITH CHECK role <> 'superadmin'` (evita escalada). |
| 6 | Un `owner` podía actualizar `tenants` (`subscription_status`, `features.max_staff`). | `GRANT UPDATE` solo sobre `name`, `brand_colors`, `timezone`. El resto, con service role (superadmin). |
| 7 | `get_auth_tenant_id()` sin `search_path` fijo (riesgo de secuestro), `LIMIT 1` sin orden y sin validar `is_active`. | `SET search_path = ''`, referencias calificadas, solo membresías activas, índice único `user_id`, `REVOKE` a PUBLIC. |
| 8 | Políticas `Admin All` sin `WITH CHECK` explícito y sin distinguir roles. | `WITH CHECK` en todas. Catálogos y caja solo `owner`; citas y clientes owner y staff. |
| 9 | `cash_movements` accesible a cualquier staff. | Solo `owner` (decisión ajustable). |
| 10 | Privilegios por defecto de Supabase sobre las tablas. | `REVOKE ALL` y grants mínimos por rol. |

## Integridad de datos

- **`staff_services` sin `tenant_id`**: se agrega, con FKs compuestas para que staff y servicio sean del mismo tenant.
- **FKs compuestas `(id, tenant_id)`** en `working_hours`, `time_blocks`, `appointments` y `cash_movements`: impiden referenciar filas de otro tenant (una cita no puede usar el servicio de otro salón).
- `working_hours.end_time > start_time`, `commission_rate` entre 0 y 100, `buffer_minutes >= 0`, `total_price >= 0`.
- `slug` con formato de label DNS, subdominios reservados bloqueados, `custom_domain` en minúsculas.
- `brand_colors` validado como hex (se inyecta en CSS).
- `uuid-ossp` reemplazado por `gen_random_uuid()` (nativo). Índices por `tenant_id`. Trigger `updated_at`.

## Pendiente / a decidir

- **Superadmin**: en el plan es un `tenant_members` con `tenant_id` obligatorio, así que pertenece a algún tenant. Se incluye `is_superadmin()`, pero el panel `/superadmin` (Sprint 4) debería usar service role en el servidor.
- **`time_blocks` vs `appointments`**: la constraint de exclusión no cubre bloqueos ni `buffer_minutes`. El anti-empalme contra bloqueos lo valida `calculateAvailableSlots` (Sprint 2).
- **Un usuario = un tenant** (índice único). Si un mismo usuario debe operar varios salones, hay que cambiar el modelo (tenant activo en el JWT).
- **Nota Supabase**: `public_staff` corre con privilegios del dueño a propósito; el linter de Supabase puede marcarlo como "security definer view".

## Desviación del plan: `proxy.ts`

El plan pide `middleware.ts`. En Next.js 16 esa convención está deprecada y se llama `proxy.ts` (misma función, runtime Node). Se implementó como `src/proxy.ts`.
Además, la carpeta es `src/app/%5Fsites/` porque en el App Router las carpetas con `_` son privadas y no enrutables; `%5F` es el `_` codificado y la URL interna sigue siendo `/_sites/[tenant_slug]`.
