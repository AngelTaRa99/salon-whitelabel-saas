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

---

# Sprint 2: reserva pública

Migración `supabase/migrations/20261203000000_sprint2_public_booking.sql`. Prueba: `supabase/tests/public_booking.sql`.

## Qué agrega

| Cambio | Por qué |
|---|---|
| `book_appointment()` (SECURITY DEFINER, `search_path` vacío, solo `EXECUTE` para anon/authenticated) | Cierra el pendiente #3 del Sprint 1. anon sigue sin `INSERT` en `customers`/`appointments`; solo puede reservar por esta función. |
| Precio y hora de fin calculados en SQL desde `services` | El cliente no puede fijar `total_price` ni alargar/acortar la cita. |
| Servicio activo, staff activo que presta el servicio, todo del mismo tenant | Evita citas con servicio o staff de otro salón (además de las FKs compuestas). |
| Validación de horario laboral en la zona horaria del tenant | La constraint de exclusión no sabe de horarios. |
| Validación contra `time_blocks` | La constraint de exclusión no cubre bloqueos (pendiente del Sprint 1). |
| `end_at = inicio + duración + buffer` | El buffer queda dentro de `prevent_staff_overbooking`, así nadie reserva encima del tiempo de limpieza. En la agenda (Sprint 3) la cita se verá con el buffer incluido. |
| `exclusion_violation` → `SLOT_TAKEN` | Dos personas reservando el mismo horario a la vez: una gana y la otra recibe un mensaje claro. |
| Ventana de reserva: futuro y máximo 60 días | Evita citas en el pasado o a años. |
| Anti-spam: máx. 3 citas futuras activas por teléfono y 30 reservas públicas por hora por tenant | Límite que no depende de la app (la función es llamable directo por la API). La app suma un límite por IP en memoria. |
| Cliente reutilizado por teléfono, sin sobrescribir sus datos | Un anónimo no puede editar la ficha de un cliente existente. |
| `tenants.whatsapp_phone` (+ `GRANT UPDATE` al owner) y en `resolve_tenant()` | Destino del botón `wa.me` del paso 4. |
| `services.category` | Filtro por categorías del paso 1. |
| `appointments.source` (`public`/`admin`) | Para el límite por tenant y para distinguir reservas en línea en el panel. |

## Pendiente

- **CAPTCHA** (Turnstile, gratis en Cloudflare) en Sprint 5: hoy el límite es por teléfono/tenant/IP, pero alguien con muchos teléfonos falsos podría llenar la agenda hasta el tope por hora.
- **Moneda por tenant**: el portal formatea en MXN.
- Los slots se generan cada `duración + buffer` desde la hora de entrada (como dice el plan). Si una cita manual queda desfasada, puede quedar un hueco sin ofrecer; se puede cambiar a pasos fijos (ej. 15 min) si el piloto lo pide.

---

# Sprint 3: panel de administración

Migración `supabase/migrations/20261204000000_sprint3_admin.sql`. Prueba: `supabase/tests/admin_operations.sql`.

| Cambio | Por qué |
|---|---|
| `claim_membership()` (SECURITY DEFINER) | Vincula la cuenta de Auth con su ficha en `tenant_members` por email, solo si el email está confirmado y la ficha no tiene cuenta. El dueño da de alta al personal sin necesitar el service role. Una cuenta = un salón. |
| `tenant_members`: `INSERT`/`UPDATE` por columnas, sin `user_id` | Con el grant del Sprint 1 un owner podía escribir cualquier `user_id` en una ficha de su salón y meter ahí una cuenta ajena. Ahora `user_id` solo lo escribe `claim_membership()`. |
| Trigger `enforce_member_rules` | Nadie puede borrarse, desactivarse ni cambiarse el rol a sí mismo (evita que el salón se quede sin dueño). Límite `features.max_staff` sobre owner + staff activos. No aplica al SQL Editor ni al service role. |
| `appointment_transition_allowed()` + trigger `enforce_appointment_rules` | Las transiciones de estado se validan en SQL, no solo en la UI (la caja y las comisiones del Sprint 4 dependen de "terminada"). Las citas del panel nacen `pending` o `confirmed`. |
| `REVOKE DELETE ON appointments` | Las citas se cancelan, no se borran: conservan el historial del cliente y la relación con la caja. |
| Índice `customers (tenant_id, lower(full_name))` | Búsqueda de clientes en el panel. |

## Decisiones

- **Caja solo del dueño** (ya estaba así en RLS desde el Sprint 1).
- **Un usuario = un salón** (índice único de Sprint 1 + `claim_membership()`).
- Las citas creadas desde el panel no exigen horario laboral (el salón decide si atiende fuera de horario), pero sí respetan la constraint anti-empalmes y los bloqueos.
- Un 10 dígitos en el teléfono del cliente se manda a WhatsApp con la lada del WhatsApp del salón (o 52 si no hay).

## Pendiente

- Bloqueos de horario (`time_blocks`: comidas, vacaciones) desde el panel: la tabla y la validación existen, falta la pantalla.
- Reprogramar una cita (hoy se cancela y se crea otra).
- Configuración del salón (nombre, colores, WhatsApp, zona horaria) desde el panel.

---

# Sprint 4: caja y superadmin

Migración `supabase/migrations/20261205000000_sprint4_cash_superadmin.sql`. Prueba: `supabase/tests/cash_superadmin.sql`.

| Cambio | Por qué |
|---|---|
| Índice único `cash_movements (appointment_id)` para ingresos | Una cita se cobra una sola vez (doble clic, dos pestañas). |
| `REVOKE UPDATE ON cash_movements` | Los movimientos no se editan; un error se borra y se registra bien. |
| Trigger `enforce_cash_rules` | `performed_by` es siempre quien registra; un cobro ligado a cita solo es ingreso y solo de una cita `completed`; respeta `features.cash_control`. |
| `superadmin_list_tenants()`, `superadmin_create_tenant()`, `superadmin_update_tenant()` | Alta/edición de salones sin service role en la app. Cada una exige `is_superadmin()`. Validan zona horaria y `max_staff`; `features` se actualiza con `||` para no perder otros flags. |

## Decisiones

- **Caja solo del dueño**; staff no la ve.
- Las **comisiones** se calculan al vuelo: citas terminadas del periodo × % actual de la ficha (no se congela el % por cita).
- **Superadmin sin service role**: la app nunca tiene una llave que salte RLS. El superadmin es una ficha con rol `superadmin` en un tenant interno `plataforma`, ligada a una cuenta propia (una cuenta = un salón, así que no puede ser la del dueño de un salón).

## Crear el superadmin (una sola vez, SQL Editor)

1. En Supabase: Authentication → Users → Add user (email + contraseña, "Auto confirm"). Usa un correo distinto al de cualquier dueño.
2. Corre (cambia el email):

```sql
INSERT INTO tenants (slug, name, timezone, subscription_status)
VALUES ('plataforma', 'Plataforma', 'America/Hermosillo', 'suspended')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tenant_members (tenant_id, user_id, full_name, email, role)
SELECT t.id, u.id, 'Superadmin', u.email, 'superadmin'
FROM tenants t, auth.users u
WHERE t.slug = 'plataforma' AND u.email = 'TU_CORREO_SUPERADMIN@ejemplo.com';
```

3. Entra a `https://<tu-dominio-vercel>/superadmin`.

## Sprint 5: marca (logo y colores)

| Cambio | Por qué |
|---|---|
| `tenants.logo_path` + CHECK `<id del salón>/logo-<16 hex>.webp` | Nadie puede apuntar el logo a otra carpeta, a `../` ni a un archivo con otra extensión. |
| Bucket `branding` público, 256 KB, solo `image/webp` | Aunque se salten la app, Storage rechaza archivos grandes u otros tipos. |
| Políticas de `storage.objects`: INSERT/DELETE solo del dueño en su carpeta (o superadmin), nombre estricto, sin UPDATE | Un salón no puede escribir en otro; los logos son inmutables. |
| `superadmin_set_branding()` | El superadmin edita marca sin service role; los CHECK validan colores y ruta. |
| `resolve_tenant()` devuelve `logo_path` | El portal pinta el logo sin consultas extra. |

La app además re-codifica toda imagen a WebP en el servidor (`src/lib/branding/image.ts`). Pruebas: `supabase/tests/branding.sql`.

## Pendiente

- Moneda por tenant.
- Cobro con método de pago (efectivo/tarjeta/transferencia) y cierre de caja con arqueo.

## Sprint 6: confirmación por enlace

Migración `supabase/migrations/20261207000000_sprint6_confirmacion_cliente.sql`. Prueba: `supabase/tests/confirmation.sql`.

- Tabla `appointment_confirmation_tokens`: solo guarda el hash SHA-256 del token, FK compuesta `(appointment_id, tenant_id)`, RLS activo y sin grants (nadie la lee desde la API).
- `issue_confirmation_token()` (solo panel): valida que la cita sea del tenant del usuario y esté pendiente; vence al empezar la cita o a los 7 días; conserva los 5 tokens más recientes por cita.
- `confirmation_by_token()` (anon): exige que el token sea del tenant de la petición; token inexistente y de otro salón dan el mismo `invalid`. Solo cambia `pending` a `confirmed`, es idempotente y devuelve únicamente servicio, especialista y hora de esa cita. Con `p_confirm = false` no cambia nada, para que las vistas previas de WhatsApp no confirmen solas.


## Sprint 7: agenda en tiempo real

Migración `supabase/migrations/20261208000000_sprint7_agenda_realtime.sql`. Prueba: `supabase/tests/realtime.sql`.
- `appointments` se agrega a la publicación `supabase_realtime` y usa `REPLICA IDENTITY FULL` (el aviso "cita confirmada" necesita el estado anterior).
- El panel abre un solo canal por pestaña (`agenda:<tenant_id>`, filtro `tenant_id=eq.<id>`), con el JWT del usuario: Realtime aplica RLS, así que un salón nunca recibe eventos de otro.

## Sprint 8: aviso de privacidad, términos y consentimiento

Migración `supabase/migrations/20261209000000_sprint8_legal_consentimiento.sql`. Prueba: `supabase/tests/legal.sql`.

- `book_appointment()` cambia de firma (dos parámetros nuevos: `p_legal_version`, `p_consent_reminders`) y la firma anterior se **borra**, para que no quede una puerta pública que reserve sin consentimiento. Sin la versión legal vigente lanza `CONSENT_REQUIRED`. En la misma transacción de la cita escribe tres filas en `consents` (aviso, términos, recordatorios por correo; este último solo es `accepted` si hubo correo). Una reserva que falla (`SLOT_TAKEN`, etc.) no deja consentimientos.
- `legal_versions` y `consents`: RLS activo y sin grants (anon y authenticated no leen ni escriben). `consents` tiene FK compuesta `(customer_id, tenant_id)` y `(appointment_id, tenant_id)`: no apunta a datos de otro salón.
- `tenant_legal_info()` (anon, `SECURITY DEFINER`): devuelve solo los datos que ya van en el aviso (nombre del salón, razón social, domicilio, correo de privacidad); nada para salones suspendidos.
- `tenants.legal_*`: el dueño las edita por el `GRANT UPDATE` de columnas y la política existente del dueño; el personal y otros salones no. `service_terms_*` no se editan directo: solo con `accept_service_terms()` (dueño, versión vigente, hora del servidor).
- `anonymize_customer()` (dueño): borra nombre, teléfono, correo y notas del cliente y de sus citas, invalida sus enlaces de confirmación y conserva citas, caja y la prueba de consentimiento. El teléfono queda como `ELIMINADO-<id>`, único y no reutilizable por el portal.
- Desviación del plan: los textos legales viven en el código (`src/lib/legal/templates.ts`, versionados con git) y no en una tabla `legal_documents`. Evita guardar y renderizar texto editable en la base (riesgo de inyección) y el versionado ya lo da git; la base solo conoce la versión (`legal_versions`).
- Para cambiar un texto: subir `LEGAL_VERSION` (`src/lib/legal/version.ts`) y agregar esa versión en una migración nueva; hasta entonces los clientes con la página abierta reciben "recarga la página".

## Sprint 9: el cliente cancela o reprograma con un enlace

Migración `supabase/migrations/20261210000000_sprint9_gestion_cita_cliente.sql`. Prueba: `supabase/tests/manage.sql`.

- Tabla `appointment_manage_tokens` (aparte de la de confirmación): solo el hash SHA-256, FK compuesta `(appointment_id, tenant_id)`, RLS activo y sin grants. El token vence al empezar la cita y, si la cita se mueve, su vencimiento se mueve con ella.
- `issue_manage_token()` (solo panel): cita del mismo tenant, `pending` o `confirmed` y a futuro; conserva los 5 más recientes.
- `manage_view_by_token()` (anon): solo lectura. Devuelve servicio, especialista, hora, si aún puede cambiar y cuántas reprogramaciones le quedan; **nunca** teléfono, correo, notas ni precio (la prueba revisa las columnas). Token inexistente, mal formado y de otro salón dan el mismo `invalid`.
- `manage_cancel_by_token()` (anon): `UPDATE ... WHERE status IN ('pending','confirmed')` (dos clics cancelan una vez), registra `cancelled_by = 'customer'` y la hora, y borra los enlaces de confirmación. Fuera del plazo (`tenants.cancellation_min_hours`, 12 por defecto) responde `too_late`.
- `manage_reschedule_by_token()` (anon): mismo servicio y especialista; valida ventana de 60 días, horario laboral en la zona del salón y bloqueos como `book_appointment()`; el empalme con otras citas lo decide la restricción de exclusión en **un solo UPDATE** (dos clientes al mismo hueco: gana uno, el otro recibe `slot_taken` y su cita original no cambia). Máximo 2 reprogramaciones y mismo plazo que cancelar.
- Las tres funciones devuelven un `outcome` (no lanzan excepciones) y no distinguen entre "no existe" y "es de otro salón"; con el salón suspendido responden `unavailable`.
- Límite conocido: al reprogramar, el propio horario actual de la cita cuenta como ocupado en el portal (no se ofrece mover la cita 15 minutos dentro de su propio hueco). SQL sí lo permitiría.
- `cancellation_min_hours` se puede cambiar con el `GRANT UPDATE` de columna y la política del dueño; todavía no hay pantalla en el panel para hacerlo.

## Sprint 10: recordatorios por correo

Migración `supabase/migrations/20261211000000_sprint10_recordatorios.sql`. Prueba: `supabase/tests/reminders.sql` (el stub de pruebas ahora crea el rol `service_role`).

- `reminder_jobs`: una fila por cita (índice único parcial `(appointment_id, kind, channel) WHERE kind = 'h24'`: dos corridas simultáneas no duplican). FK compuestas con `ON DELETE CASCADE`. RLS: el panel solo lee las de su salón y solo columnas sin `provider_message_id` ni `locked_at`; nadie escribe desde el cliente.
- Todas las funciones del envío (`claim_reminders`, `reminder_prepare`, `complete_reminder`, `reminder_optout`, `reminder_skip_reason`) son `SECURITY DEFINER`, `search_path = ''` y `GRANT` **solo a `service_role`**: anon y authenticated no pueden ejecutarlas (la prueba lo verifica). La llave service_role vive solo en variables de Vercel.
- `claim_reminders()`: reglas en SQL (cita activa, entre 3 h y 24 h antes, salón con recordatorios activos y datos legales completos, cliente con correo, no anonimizado y con consentimiento vigente `reminders_email`; solo de 08:00 a 20:59 hora del salón; tope diario). Usa `FOR UPDATE SKIP LOCKED` y marca `sending`; un trabajo que quede 15 min en `sending` regresa a la cola. Revalida lo que sigue en cola antes de enviar.
- Reintentos: 3 intentos con espera de 1, 5 y 30 min; luego `failed`. Resend recibe como `Idempotency-Key` el id del trabajo, así un reintento no duplica el correo.
- Si la cita cambia de hora (trigger `appointments_reminder_reschedule`), se borran los trabajos pendientes y el ya enviado pasa a `h24_superseded`, de modo que se puede mandar un recordatorio nuevo con la hora correcta.
- Baja: `reminder_optout()` agrega un consentimiento `accepted = false` (no borra evidencia). El enlace del correo es `id del trabajo + HMAC` (clave derivada de `CRON_SECRET`), verificado en la app; GET solo muestra la confirmación y POST aplica.
- `set_reminders_email()` (solo dueño) exige datos legales completos para encender.
- El enlace de gestión del correo es un token del Sprint 9 emitido por `reminder_prepare()`; el token en claro solo existe en el correo.
- Límite conocido: si el correo ya salió y la ruta se cae antes de registrar `sent`, el trabajo se reintenta a los 15 min y Resend lo deduplica por la llave de idempotencia (válida 24 h).

## Sprint 12: hardening

Pruebas: `supabase/tests/hardening.sql` (corre con las demás) y `supabase/tests/concurrent_claim.sh` (manual, solo en base de pruebas).

- Auditoría estructural automática: toda tabla de `public` con RLS; sin privilegios de `anon` sobre las tablas sensibles; toda función `SECURITY DEFINER` con `search_path` fijo; ninguna ejecutable por `PUBLIC`; las del envío solo para `service_role`; toda tabla con `tenant_id` tiene política salvo las cerradas a propósito (`consents`, tokens). Cubre tablas y funciones futuras sin tocar la prueba.
- Carga: 560 citas dentro de la ventana en una pasada, por lotes de 20: 560 reclamadas, ninguna repetida, segunda pasada no reclama nada.
- Corte del cron de 20 h: al volver solo se reclaman citas que aún cumplen las reglas (nada ya pasado ni a menos de 3 h); a las 22:00 locales no sale nada.
- Tope diario: con tope 100 nunca salen más de 100 en 24 h.
- Concurrencia real: 6 sesiones reclamando a la vez 400 recordatorios (`FOR UPDATE SKIP LOCKED`): 400 reclamados, 400 distintos.
- Revisión de logs: los únicos `console.error` registran errores de configuración o código y mensaje de Postgres (ya no el objeto completo, cuyos `details` pueden traer teléfono o correo). Las rutas de recordatorios no registran direcciones ni contenido.
- `npm audit --omit=dev`: 0 vulnerabilidades (3-dic-2026).

