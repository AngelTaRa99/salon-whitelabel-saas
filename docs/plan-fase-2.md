# Plan Fase 2: recordatorios, cancelación/reprogramación y aviso legal

Documento de referencia técnica, mismo formato que la planeación original. **Es un plan: no se construye nada hasta que Angel lo apruebe.** Cubre tres puntos:

1. Recordatorios automáticos al cliente ~24 h antes de la cita (WhatsApp o correo).
2. Cancelar o reprogramar la cita por el propio cliente con un enlace seguro (reutiliza el patrón del token de confirmación).
5. Aviso de privacidad y términos de uso conforme a la LFPDPPP, con aceptación al reservar.

Los precios son los publicados al 3-dic-2026 y **cambian** (Meta puede cambiarlos el primer día de cada trimestre): revisar antes de presupuestar. Lo legal es un borrador técnico, **no asesoría jurídica**: ver sección 9.

---

# 1. Resumen ejecutivo

## Estado de partida (ya en `main`)

Sprints 1 a 7 (esquema, reservas, admin, caja/superadmin, marca, confirmación por enlace de WhatsApp, agenda en vivo con Realtime), redirección a caja y botones de demo/contacto. El patrón que se reutiliza: token de 256 bits en base64url, solo su hash SHA-256 en BD, tabla sin grants, una función `SECURITY DEFINER` como única puerta pública, GET que no cambia nada y POST que sí (`src/lib/confirmation/token.ts`, migración `20261207...sprint6_confirmacion_cliente.sql`).

## Hallazgo importante: `customers.email` es opcional

El flujo de reserva pide teléfono y deja el correo opcional. En México el cliente típico da WhatsApp, no correo. Un recordatorio solo por correo llegaría a una fracción de los clientes. Por eso la recomendación es **correo primero (barato y rápido de construir) y WhatsApp después, ambos detrás de una abstracción de canal**, y volver el correo más atractivo en el formulario ("para recordarte tu cita").

## Orden de los sprints

| Sprint | Tema | Por qué en este orden |
|---|---|---|
| 8 | Aviso de privacidad, términos y consentimiento (punto 5) | Sin consentimiento registrado no se debe enviar ningún mensaje automático; además WhatsApp exige opt-in. |
| 9 | Enlace de gestión: cancelar y reprogramar (punto 2) | Se puede usar ya, compartiéndolo a mano por `wa.me`; los recordatorios después solo lo incluyen. |
| 10 | Motor de recordatorios + correo (punto 1) | Cola, programación y primer canal. |
| 11 (pospuesto) | WhatsApp Cloud API (punto 1) | Depende de cuentas y plantillas de Meta (plazos externos); detrás de un flag por salón. |
| 12 | Hardening y piloto | Pruebas de carga, seguridad y salida al salón piloto. |

La numeración continúa la del repo (migraciones hasta `sprint7`).

---

# 1b. Decisiones tomadas por Angel (3-dic-2026)

| # | Decisión | Efecto en el plan |
|---|---|---|
| D1 | **Empezar por correo.** | Sprint 10 entrega el canal de correo (Resend). El Sprint 11 (WhatsApp Cloud API) queda **pospuesto**: no se construye ni se hacen trámites con Meta por ahora. La interfaz `ReminderChannel` se mantiene para sumarlo después. |
| D2 | **Programar con Supabase** (`pg_cron` + `pg_net`). | Se mantiene la recomendación tal cual; Vercel Cron queda como destino futuro al pasar a Pro. |
| D3 | **Valores por defecto aprobados**, salvo la cancelación: **mínimo 24 h antes** (D3.3 pasa de 12 h a 24 h). | `tenants.cancellation_min_hours` con valor por defecto 24; el rango permitido sigue siendo configurable por salón. Recordatorio a 24 h, silencio 21:00-08:00 y máximo 2 reprogramaciones, sin cambios. |
| D4 | **Adelante con el aviso legal.** | Sprint 8 arranca primero. La revisión de abogado (D3.6) sigue recomendada antes del piloto. |

Consecuencia de D1 y D3 juntas: con el recordatorio a 24 h y la cancelación libre hasta 24 h antes, el recordatorio llega justo en el límite del plazo. Para que el cliente pueda actuar, el recordatorio se envía **unas 26 h antes** (no 24 h exactas), de modo que el enlace aún permita cancelar. Se ajusta en el Sprint 10 (`computeSendAt`) y queda como pendiente de confirmar con Angel en ese sprint.

---

# 2. Decisiones que Angel debía tomar (opciones y costos) (con costo real y recomendación)

## D1. Canal de los recordatorios

| Opción | Costo | Pros | Contras |
|---|---|---|---|
| **Correo con Resend** | Gratis hasta 3,000 correos/mes y 100/día (3 dominios, retención de 30 días). Pro: US$20/mes por 50,000. | Cero trámite, se integra en un día, ya estaba en el plan original. | Solo llega a quien dio correo; 100/día es un tope real si hay varios salones. |
| **WhatsApp Cloud API (Meta)** | Plantilla de *utilidad* en México: **US$0.0085** (≈ MXN 0.16) por mensaje entregado desde el 1-oct-2026. Marketing: US$0.0397. Sin cuota mensual de Meta; sí un método de pago en la cuenta de Meta. | Es donde está el cliente; mayor tasa de lectura. | Requiere cuenta de negocio de Meta verificada, número dedicado, plantillas aprobadas, y la plantilla debe ser *utilidad* (si lleva promoción Meta la recategoriza a marketing, 4.7× más cara). Aprobación y verificación toman días. |
| **Ambos (recomendado)** | Correo gratis + WhatsApp por mensaje. | Cubre a todos; WhatsApp si hay teléfono con opt-in, correo como respaldo. | Más código (pero la abstracción de canal lo hace pequeño). |

**Costo de WhatsApp en números** (un recordatorio por cita, tarifa utilidad):

| Escenario | Recordatorios/mes | WhatsApp | Correo |
|---|---|---|---|
| Piloto: 1 salón, 150 citas | 150 | ≈ US$1.3 (≈ MXN 23) | $0 |
| Fase 1: 10 salones × 200 | 2,000 | ≈ US$17 (≈ MXN 313) | $0 (dentro de 3,000/mes) |
| 20 salones × 200 | 4,000 | ≈ US$34 (≈ MXN 626) | Rebasa 3,000/mes: Resend Pro US$20 |

Con la política de abajo el costo de WhatsApp se puede **repercutir o limitarse por salón** (flag `features.reminders`).

Notas de precio:
- Desde el 1-oct-2026 los mensajes de utilidad dentro de la ventana de 24 h **también se cobran** (antes eran gratis). Un recordatorio a 24 h está casi siempre fuera de la ventana, así que de todos modos va con plantilla de pago; cuenta como utilidad, no como servicio.
- Meta cobra en la moneda de la cuenta; una cuenta con facturación en MXN puede mostrar cifras distintas a la tarifa en USD. Confirmar en el administrador de WhatsApp.
- Fuentes: [Voltade, cambios de octubre 2026](https://voltade.com/learn/whatsapp/whatsapp-api-pricing-changes-october-2026) (USD por mensaje, México), [iTechDev, México 2026](https://itechdev.com.mx/en/blog/precio-whatsapp-business-api-mexico-2026) (MXN 0.1565 utilidad, 0.7298 marketing), [Resend pricing](https://resend.com/pricing.md). Son terceros; el dato definitivo es la tarjeta de tarifas de Meta.

**Sub-decisión D1b (solo WhatsApp): ¿un número de la plataforma o uno por salón?**
- *Número de la plataforma* (recomendado para arrancar): una sola verificación de Meta, el mensaje dice "Recordatorio de {salón}". El cliente responde a un número que no es del salón; se resuelve con un botón de respuesta rápida "Contactar al salón" que abre `wa.me` del salón.
- *Número por salón* (registro incrustado de Meta): mejor marca, pero cada salón pasa su propia verificación y su propio número dedicado. Es trabajo de Fase 2 del negocio (100+ salones), no ahora.

**Recomendación D1:** correo en el Sprint 10 y WhatsApp con número de la plataforma en el Sprint 11, ambos opcionales por salón. Si Angel prefiere empezar solo con uno, que sea correo (sin trámites) y dejar WhatsApp para cuando el piloto demuestre la necesidad.

## D2. Cómo programar los envíos

Restricciones verificadas:
- **Vercel Hobby**: los cron solo corren **una vez al día** y con precisión de ±59 min; las expresiones más frecuentes hacen fallar el despliegue ([docs de Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing)). Además Hobby no admite uso comercial: en cuanto haya salones pagando, el proyecto debe estar en **Vercel Pro (US$20 por usuario/mes)**, donde el cron llega a una vez por minuto ([plan Hobby](https://vercel.com/docs/plans/hobby)).
- **Supabase Free**: 500 MB, proyecto **pausado tras 1 semana sin actividad**, sin respaldos automáticos; Pro desde US$25/mes ([precios](https://supabase.com/pricing)). Un proyecto pausado no envía recordatorios: con salones reales hay tráfico diario, pero conviene el aviso en el runbook.

| Opción | Costo | Precisión | Veredicto |
|---|---|---|---|
| Vercel Cron en Hobby | $0 | Diaria, ±59 min | No sirve: un recordatorio "24 h antes" necesita una ejecución al menos cada 15–30 min. Y Hobby es no comercial. |
| **`pg_cron` + `pg_net` de Supabase llamando a una ruta protegida de la app** | $0 en Free (usa la BD que ya existe) | Cada 5–15 min | **Recomendado ahora.** No depende del plan de Vercel. Hay que confirmar que `pg_cron` y `pg_net` están disponibles en el proyecto (se activan en *Database → Extensions*). |
| Vercel Cron en Pro | Incluido en los US$20/usuario | Por minuto | Es el destino cuando se pase a Pro; la ruta es la misma, solo cambia quién la llama. |
| GitHub Actions `schedule` | $0 | Mínimo 5 min, con retrasos frecuentes | Plan B; sin garantía de puntualidad. |
| Servicio externo de cron (cron-job.org, etc.) | $0 | 1 min | Plan C; agrega un tercero con el secreto. |

**Recomendación D2:** `pg_cron` cada 10 minutos que llama con `pg_net` a `POST /api/cron/reminders` con un secreto en Supabase Vault. La ruta reclama trabajos de una cola idempotente (sección 4), así que ejecutar dos veces no duplica envíos. Al pasar a Vercel Pro se puede cambiar a Vercel Cron sin tocar la lógica.

## D3. Otras decisiones menores (con valor por defecto propuesto)

| # | Decisión | Propuesta |
|---|---|---|
| D3.1 | Anticipación del recordatorio | 24 h antes (ventana de ±30 min). Segundo recordatorio a 2 h queda para después. |
| D3.2 | Horario de silencio | No enviar de 21:00 a 08:00 en la zona del salón; si cae en silencio, se adelanta a las 20:00 del día previo o se envía a las 08:00 si la cita es después de las 10:00. |
| D3.3 | Cancelación libre hasta | **24 h antes** (decidido por Angel; configurable por salón en `cancellation_min_hours`). Dentro de ese plazo el enlace muestra "contacta al salón" con `wa.me`. |
| D3.4 | Reprogramaciones por cita | Máximo 2. |
| D3.5 | Quién es el "responsable" de los datos | El **salón** es el responsable y la **plataforma es encargada** (ver sección 5.3). Requiere que Angel acepte esa estructura. |
| D3.6 | Revisión legal | Recomendada una sola vez, sobre las plantillas, antes del piloto (sección 9). |

---

# 3. Reglas arquitectónicas de esta fase

- Se mantienen todas las del plan original: `tenant_id` explícito en toda consulta, TIMESTAMPTZ en UTC, conversión a la zona del salón en la UI, TypeScript estricto sin `any`, zod en los bordes.
- **Puerta pública = funciones `SECURITY DEFINER`** con `search_path = ''`, `REVOKE ALL ... FROM PUBLIC` y `GRANT` solo a `anon`/`authenticated` según corresponda. Tablas nuevas sin políticas ni grants para `anon`.
- **Ninguna acción cambia estado con un GET** (los previsualizadores de WhatsApp y los antivirus abren enlaces).
- **Canal = interfaz**: `ReminderChannel { send(job): Promise<SendResult> }` con `EmailChannel` y `WhatsAppChannel`; la cola y la política (horario, opt-in, reintentos) no conocen al proveedor.
- **Idempotencia primero**: `UNIQUE (appointment_id, kind, channel)` en la cola; el envío usa la clave de idempotencia del proveedor cuando existe.
- **Secretos solo en variables de entorno del servidor** (`RESEND_API_KEY`, `WHATSAPP_TOKEN`, `CRON_SECRET`); `src/lib/env.ts` los valida y nunca se exponen con `NEXT_PUBLIC_`.
- **PII mínima en mensajes y logs**: no se registra el teléfono ni el correo completos (se enmascaran), nunca el token en claro.

---

# 4. Esquema de base de datos previsto (migraciones)

Cada migración con su archivo de prueba en `supabase/tests/` y su sección en `docs/sql-review.md`, como en los sprints anteriores.

## Migración `sprint8_legal_consentimiento` (Sprint 8)

> Implementado con una desviación: los textos legales viven en el código (`src/lib/legal/templates.ts`) y la base solo guarda las versiones (`legal_versions`); no hay tabla `legal_documents`. Ver `docs/sql-review.md`.

```sql
-- Datos del responsable (el salón) para el aviso de privacidad
ALTER TABLE tenants
  ADD COLUMN legal_name TEXT,                 -- razón social o nombre de la persona
  ADD COLUMN legal_address TEXT,              -- domicilio (obligatorio en el aviso)
  ADD COLUMN privacy_contact_email TEXT;      -- para solicitudes ARCO

-- Versiones de los textos legales (de la plataforma; el del salón se arma con plantilla + sus datos)
CREATE TABLE legal_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('privacy_notice', 'terms')),
  version TEXT NOT NULL,
  body_md TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, version)
);

-- Prueba de aceptación: qué versión aceptó quién y cuándo
CREATE TABLE consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  appointment_id UUID,
  purpose TEXT NOT NULL CHECK (purpose IN ('privacy_notice', 'terms', 'reminders_whatsapp', 'reminders_email')),
  document_version TEXT,
  accepted BOOLEAN NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers (id, tenant_id) ON DELETE CASCADE
);
-- Sin políticas ni grants públicos; se escribe solo desde la función de reserva.
```

Además: la función de reserva existente recibe `p_accepted_terms_version`, `p_consent_reminders` (bool) y **rechaza** la reserva si falta la aceptación (`CONSENT_REQUIRED`). Una tarea de anonimización de cliente (función de admin) que sustituye nombre/teléfono/correo por valores neutros sin romper `appointments ... ON DELETE RESTRICT`.

## Migración `sprint9_gestion_cita_cliente` (Sprint 9)

Tabla propia, **sin tocar** `appointment_confirmation_tokens` (lo ya entregado no se modifica):

```sql
CREATE TABLE appointment_manage_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  appointment_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,            -- = hora de inicio de la cita
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments (id, tenant_id) ON DELETE CASCADE
);
ALTER TABLE tenants ADD COLUMN cancellation_min_hours INT NOT NULL DEFAULT 24 CHECK (cancellation_min_hours BETWEEN 0 AND 168);
ALTER TABLE appointments
  ADD COLUMN cancelled_by TEXT CHECK (cancelled_by IN ('customer', 'staff')),
  ADD COLUMN cancelled_at TIMESTAMPTZ,
  ADD COLUMN reschedule_count INT NOT NULL DEFAULT 0;
```

Funciones públicas (patrón de `confirmation_by_token`, mismo resultado para "no existe" y "es de otro salón"):
- `manage_view_by_token(p_tenant_id, p_token_hash)`: solo lectura; devuelve servicio, especialista, hora, y si aún se puede cancelar/reprogramar.
- `manage_cancel_by_token(p_tenant_id, p_token_hash)`: pasa a `cancelled` con `UPDATE ... WHERE status IN ('pending','confirmed')` (dos clics = una cancelación); respeta `cancellation_min_hours`.
- `manage_reschedule_by_token(p_tenant_id, p_token_hash, p_new_start)`: **un solo UPDATE** de `start_at/end_at`; la restricción `EXCLUDE` anti-empalme decide si hay choque y se traduce a `SLOT_TAKEN`. Valida horario laboral y bloqueos con la misma lógica que la reserva, máximo 2 reprogramaciones, y emite token nuevo.
- `issue_manage_token(p_appointment_id, p_token_hash)`: solo `authenticated`/servidor, igual que `issue_confirmation_token`.

## Migración `sprint10_recordatorios` (Sprint 10)

```sql
CREATE TABLE reminder_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  appointment_id UUID NOT NULL,
  kind TEXT NOT NULL DEFAULT 'h24' CHECK (kind IN ('h24')),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  send_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,                             -- sin PII
  provider_message_id TEXT,
  sent_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  UNIQUE (appointment_id, kind, channel),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX reminder_jobs_due_idx ON reminder_jobs (send_at) WHERE status = 'queued';

-- Flag por salón dentro de tenants.features (JSONB), apagado por defecto en los existentes:
UPDATE tenants
SET features = jsonb_set(features, '{reminders}', '{"email": false, "whatsapp": false}', true)
WHERE NOT features ? 'reminders';

CREATE TABLE notification_optouts (           -- baja desde el enlace del mensaje
  tenant_id UUID NOT NULL, customer_id UUID NOT NULL, channel TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, channel)
);
```

Funciones: `enqueue_reminders()` (programa trabajos para citas futuras con consentimiento), `claim_due_reminders(p_limit)` con `FOR UPDATE SKIP LOCKED` (varias ejecuciones concurrentes no se pisan), `complete_reminder(...)`. Un trigger sobre `appointments` cancela (`skipped`) o reprograma los trabajos cuando la cita se cancela o cambia de hora. Se agrega `cron.schedule('reminders', '*/10 * * * *', ...)` con `net.http_post` hacia la app.

## Migración `sprint11_whatsapp` (Sprint 11)

Solo columnas de configuración (`tenants.features.reminders.whatsapp`, id de plantilla y estado en una tabla `whatsapp_templates` de la plataforma) y estados de entrega recibidos por webhook (`delivered`, `read`, `failed`) en `reminder_jobs`.

---

# 5. Funcionalidades y desglose

## 5.1 Recordatorios (punto 1)

- Mensaje: servicio, especialista, fecha y hora en la zona del salón, dirección si existe, y **un solo enlace** `/cita/<token>` para confirmar, cancelar o reprogramar. Pie con "Responde BAJA o usa este enlace para dejar de recibir recordatorios".
- Solo se programa si hay consentimiento de recordatorios para ese canal y no hay baja.
- Citas reservadas con menos de 3 h de anticipación no generan recordatorio (ya se confirma al reservar).
- El panel muestra en la ficha de la cita el estado del recordatorio (en cola, enviado, falló, omitido) y permite reenviar a mano.
- Salón con `subscription_status = suspended` no envía.

## 5.2 Cancelar y reprogramar (punto 2)

Página pública `/cita/[token]` en el sitio del salón (`/_sites/[tenant_slug]/cita/[token]`):
1. GET: muestra servicio, especialista, hora; botones **Confirmar**, **Reprogramar**, **Cancelar** según el estado y el plazo.
2. Reprogramar: selector de fecha y de hora usando `calculateAvailableSlots()` existente (mismo servicio y especialista por defecto), confirmación con POST.
3. Cancelar: confirmación explícita ("¿Seguro?") y POST.
4. Resultado idempotente (volver a abrir el enlace no repite la acción) y mensaje claro si el plazo venció, con `wa.me` al salón.
5. La agenda del panel se actualiza sola (Realtime ya existe); el salón recibe aviso por correo opcional.

## 5.3 Aviso de privacidad y términos (punto 5)

Marco (verificado en fuentes secundarias, ver sección 9): la **nueva LFPDPPP se publicó el 20-mar-2025 y está vigente desde el 21-mar-2025**; sustituye al INAI por la Secretaría Anticorrupción y Buen Gobierno como autoridad; mantiene los derechos ARCO; exige que el aviso indique los datos tratados, señale los sensibles y separe las finalidades que requieren consentimiento; en recolección electrónica basta un **aviso simplificado** que enlace al integral ([Garrigues](https://www.garrigues.com/es_ES/noticia/mexico-nueva-ley-federal-proteccion-datos-personales-posesion-particulares-introduce)).

**Estructura de responsabilidades (decisión D3.5):**
- Cada **salón** decide para qué usa los datos de sus clientes: es el **responsable**. Su aviso lleva su razón social, domicilio y correo para ARCO (los campos nuevos de `tenants`).
- La **plataforma** guarda y procesa esos datos por cuenta del salón: es **encargada**. Esto exige un contrato de encargo: se resuelve con los **Términos del servicio para salones**, que el dueño acepta al darse de alta (casilla en el alta del superadmin o primer ingreso al panel).

**Entregables de texto (plantillas versionadas en `legal_documents`):**
1. *Aviso de privacidad integral* del salón (plantilla con campos del salón): datos recabados (nombre, teléfono, correo opcional, historial de citas, notas), finalidades primarias (agendar y gestionar la cita, confirmar, recordar) y secundarias separadas (ninguna por defecto), transferencias (la plataforma y sus proveedores: Supabase, Vercel, Resend, Meta), medios para ejercer ARCO, cambios al aviso.
2. *Aviso simplificado* de una pantalla en el formulario, con enlace al integral.
3. *Términos de uso para el cliente final* (reservar, cancelar, plazos, asistencia).
4. *Términos del servicio para salones* (incluye el encargo de datos).

**Aceptación al reservar (paso 4 del flujo):**
- Casilla **sin marcar** "He leído el aviso de privacidad y acepto los términos" (obligatoria; el servidor lo exige).
- Casilla **separada y opcional** "Quiero recibir recordatorios por WhatsApp / correo" (necesaria como opt-in; WhatsApp lo exige por política de Meta).
- Se guarda `document_version` y la hora en `consents`.

**Datos sensibles:** `customers.notes` podría contener salud (alergias a tintes, embarazo). Eso es dato sensible y exige consentimiento expreso. Propuesta: aclarar en el aviso y en el panel que las notas son para preferencias, y agregar una advertencia junto al campo; si el salón necesita fichas de salud, se diseña aparte con consentimiento expreso.

**Derechos ARCO:** página `/privacidad` del salón con el aviso y el correo de contacto, y acción de admin "anonimizar cliente" (Sprint 8). Plazos de respuesta y retención se declaran en el aviso.

---

# 6. Roadmap por sprints

Cada sprint termina con `npm run lint`, `npm run typecheck`, `npm test` y las pruebas SQL en verde, y con su nota en `docs/sql-review.md`.

```
Sprint 8: Aviso legal, términos y consentimiento (punto 5)
├── Migración sprint8 (campos legales en tenants, legal_documents, consents)
├── Plantillas de aviso integral/simplificado y términos (versionadas)
├── Páginas /privacidad y /terminos por salón
├── Casillas en el paso 4 de reserva + validación en servidor y en la función SQL
├── Admin: captura de datos legales del salón y "anonimizar cliente"
└── Alta de salón: aceptación de los Términos del servicio

Sprint 9: Enlace de gestión del cliente (punto 2)
├── Migración sprint9 (tokens de gestión, cancelación, contador)
├── src/lib/manage/{token,queries,actions}.ts (reutiliza generateToken/hashToken)
├── Página /cita/[token]: ver, confirmar, cancelar, reprogramar
├── Botón "Enviar enlace de gestión" en el panel (wa.me, como la confirmación)
└── Rate limit por IP y por token

Sprint 10: Motor de recordatorios + correo (punto 1)
├── Migración sprint10 (reminder_jobs, optouts, pg_cron)
├── Ruta POST /api/cron/reminders protegida con CRON_SECRET
├── Interfaz ReminderChannel + EmailChannel (Resend) + plantilla HTML/texto
├── Política: ventana, horario de silencio, consentimiento, bajas
└── Estado del recordatorio en la ficha de la cita

Sprint 11 (POSPUESTO por decisión de Angel): WhatsApp Cloud API (punto 1)
├── Plantilla de utilidad aprobada + WhatsAppChannel
├── Webhook de estados de entrega y de respuesta BAJA (firma verificada)
└── Flag por salón features.reminders.whatsapp

Sprint 12: Hardening y piloto
├── Pruebas de concurrencia y de carga del cron
├── Revisión de seguridad completa y de privacidad (logs sin PII)
├── Runbook (cron caído, proveedor caído, proyecto pausado)
└── Activación en el salón piloto y medición (tasa de recordatorios entregados, cancelaciones, no-shows)
```

## Sprint 8: Aviso legal, términos y consentimiento

**Criterios de aceptación**
- No se puede reservar sin aceptar el aviso y los términos, ni desde la UI ni llamando directo a la función SQL.
- Cada reserva deja filas en `consents` con la versión vigente y la hora; la casilla de recordatorios opcional queda registrada como aceptada o no.
- `/privacidad` y `/terminos` de cada salón muestran los textos con los datos de ese salón; si faltan datos legales, el panel avisa y el alta de recordatorios queda bloqueada.
- "Anonimizar cliente" deja la cita intacta (para caja) y elimina nombre, teléfono y correo.
- Cambiar la versión del aviso no altera consentimientos anteriores.

**Pruebas**
- Unitarias: validación zod del formulario (casilla obligatoria), render de plantillas con y sin datos faltantes.
- SQL (`supabase/tests/legal.sql`): reserva sin versión falla con `CONSENT_REQUIRED`; con versión inexistente falla; `consents` se escribe en la misma transacción que la cita; anon no puede leer ni escribir `consents` directo.
- Aislamiento: un salón no ve consentimientos de otro (extender `rls_isolation.sql`).
- E2E manual en celular: flujo completo con y sin casillas.

**Seguridad:** `consents` sin grants; textos legales renderizados como Markdown **sanitizado** (sin HTML crudo) para que un dueño no inyecte scripts en `/privacidad`; los campos legales se validan con zod y límite de longitud.

**Migración:** `sprint8_legal_consentimiento`.

**Angel debe:** aprobar el texto de las plantillas; decidir si quiere abogado (D3.6); dar los datos legales del salón piloto (razón social o nombre, domicilio, correo para ARCO); aceptar la estructura responsable/encargada (D3.5).

## Sprint 9: Enlace de gestión del cliente

**Criterios de aceptación**
- Con un token válido el cliente ve su cita y puede confirmar, cancelar o reprogramar; con uno inválido, de otro salón, vencido o de cita ya finalizada ve el mismo mensaje genérico.
- Cancelar libera el horario al instante (aparece como disponible en el portal y la agenda lo muestra cancelada por el cliente).
- Reprogramar a un horario ocupado devuelve `SLOT_TAKEN` sin perder la cita original; dos reprogramaciones simultáneas al mismo hueco: gana una.
- Fuera del plazo (`cancellation_min_hours`) los botones se reemplazan por "contacta al salón".
- Máximo 2 reprogramaciones; la tercera se rechaza.
- Abrir el enlace (GET) nunca cambia el estado.

**Pruebas**
- Unitarias: `token.test.ts` extendido (formato, hash), cálculo del plazo, mensajes de resultado.
- SQL (`supabase/tests/manage.sql`): cancelar dos veces es idempotente; cancelar dentro del plazo falla; reprogramar respeta horario, bloqueos, empalmes y contador; token de otro tenant devuelve `invalid`; la tabla no es accesible para `anon`/`authenticated`; token vence al empezar la cita.
- Concurrencia: ampliar `scripts/concurrency-test.mjs` con N reprogramaciones simultáneas al mismo hueco (debe quedar exactamente 1) y N cancelaciones simultáneas.
- E2E: reservar, recibir enlace, reprogramar, ver el cambio en vivo en la agenda.

**Seguridad (lista de comprobación)**
- Token de 256 bits, solo hash en BD, comparación en SQL por índice único (sin comparación de cadenas en la app).
- Enumeración: respuestas y tiempos iguales para "no existe" y "otro salón"; rate limit por IP (`rate-limit.ts` existente) y límite de intentos inválidos.
- CSRF: mutaciones solo por Server Actions / POST con comprobación de origen.
- Cabeceras en `/cita/*`: `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `Cache-Control: no-store` (el token en la URL no debe filtrarse a otros sitios ni a buscadores).
- La respuesta pública solo devuelve servicio, especialista y hora (nada de teléfono, correo, notas ni precio).
- Un token solo opera sobre su cita; un enlace viejo no sirve tras la hora de la cita.
- Revisar en `docs/sql-review.md`: `SECURITY DEFINER`, `search_path = ''`, grants mínimos.

**Migración:** `sprint9_gestion_cita_cliente`.

**Angel debe:** elegir el plazo de cancelación por defecto y el máximo de reprogramaciones (D3.3, D3.4); probar con el salón piloto el texto de los mensajes.

## Sprint 10: Motor de recordatorios + correo

**Criterios de aceptación**
- Una cita futura con consentimiento de correo y correo capturado genera un trabajo para 24 h antes; llega un correo con el enlace de gestión.
- Ejecutar el cron dos veces seguidas, o dos instancias a la vez, **no** duplica correos.
- Cancelar o reprogramar una cita cancela o recalcula su recordatorio.
- Sin consentimiento, sin correo, con baja, salón suspendido o cita reservada con menos de 3 h: el trabajo queda `skipped` con motivo.
- Horario de silencio respetado en la zona del salón (incluye cambio de horario si aplica a la zona).
- Fallo del proveedor: reintentos con espera creciente (máx. 3) y luego `failed` visible en el panel; un fallo no bloquea a los demás.
- La ruta del cron rechaza llamadas sin el secreto.
- Respeta el límite de Resend Free (100/día): al acercarse, los restantes se difieren, no se pierden, y se avisa a Angel.

**Pruebas**
- Unitarias: función pura `computeSendAt(startAt, tz, now)` con casos de silencio, citas tempranas, citas cercanas; renderizado de plantilla; enmascarado de PII.
- SQL (`supabase/tests/reminders.sql`): `claim_due_reminders` con dos sesiones concurrentes no entrega el mismo trabajo; `UNIQUE` evita duplicados; trigger de cancelación; aislamiento por tenant.
- Integración con proveedor simulado (mock de Resend): éxito, 429, 5xx, timeout.
- Manual: correo real a una bandeja de Gmail y Outlook; revisar que no caiga en spam (SPF, DKIM, DMARC en verde).
- Simulación de reloj: adelantar el tiempo en pruebas, sin esperar 24 h reales.

**Seguridad**
- `CRON_SECRET` comparado en tiempo constante; sin él, 401 y sin detalles.
- La ruta no acepta parámetros del cliente (el trabajo sale de la BD).
- La llave de Resend solo en servidor; el remitente usa un dominio verificado (SPF/DKIM/DMARC) para evitar suplantación.
- Los correos no incluyen datos de más; el enlace de baja usa su propio token.
- Logs sin correo ni teléfono completos ni tokens.
- El secreto de `pg_net` se guarda en Supabase Vault, no en el SQL de la migración.

**Migración:** `sprint10_recordatorios`.

**Angel debe:** crear la cuenta de Resend, **verificar el dominio de envío** (registros DNS en Cloudflare: SPF, DKIM, DMARC), generar la llave API y ponerla en Vercel (`RESEND_API_KEY`); generar un `CRON_SECRET` aleatorio y ponerlo en Vercel y en Supabase Vault; activar `pg_cron` y `pg_net` en Supabase; decidir si el salón piloto activa correo.

## Sprint 11 (pospuesto): WhatsApp Cloud API

> Pospuesto por decisión de Angel (empezar solo por correo). Se conserva como referencia.

**Criterios de aceptación**
- Con la plantilla aprobada y el consentimiento de WhatsApp, el cliente recibe el recordatorio con el enlace; el estado pasa a entregado/leído por webhook.
- Sin teléfono válido (formato E.164 de México) o sin consentimiento: se cae a correo si hay, si no `skipped`.
- Responder BAJA registra la baja y no se vuelve a enviar.
- Si Meta rechaza o recategoriza la plantilla, el canal se desactiva solo y se avisa; no se envía nada.
- Flag por salón: apagado = cero mensajes y cero costo.

**Pruebas**
- Unitarias: normalización de teléfono mexicano (con y sin `+52`, 10 dígitos, 521 antiguo), armado de parámetros de plantilla, mapeo de errores de Meta.
- Webhook: firma `X-Hub-Signature-256` válida/ inválida/ ausente, repetición del mismo evento (idempotente), eventos desordenados.
- Integración con mock de la API; luego prueba real con el número de prueba que da Meta (hasta 5 destinatarios) antes de pasar a producción.
- Costo: contador mensual por salón en `reminder_jobs` para cuadrar contra la factura de Meta.

**Seguridad**
- Verificación de firma del webhook obligatoria; token de verificación de suscripción aleatorio.
- Token de acceso de Meta de larga duración (usuario del sistema) solo en servidor; rotación documentada.
- Sin contenido de marketing en la plantilla (evita recategorización y respeta la política de Meta).
- El webhook no confía en `tenant_id` que venga en el cuerpo: se resuelve desde `provider_message_id`.

**Migración:** `sprint11_whatsapp`.

**Angel debe (con plazos de terceros, conviene empezar en paralelo desde el Sprint 8):**
1. Crear la cuenta de **Meta Business** y completar la verificación del negocio (documentos del negocio; puede tardar días).
2. Registrar un **número dedicado** para la plataforma (no puede estar activo en la app de WhatsApp normal).
3. Crear la app de Meta con WhatsApp, un **usuario del sistema** y su token permanente; agregar un **método de pago** en el administrador de WhatsApp.
4. Aprobar la plantilla de utilidad (la redacta Claude, la envía Angel) y registrar en Vercel `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`.

## Sprint 12: Hardening y piloto

**Criterios de aceptación**
- 500 citas simuladas dentro de la ventana se procesan en una pasada sin duplicados ni errores.
- Auditoría de seguridad de la fase: sin hallazgos altos abiertos.
- Runbook probado: cron caído (recuperación al volver, sin envíos masivos tardíos: los recordatorios con cita ya pasada se omiten), proveedor caído, proyecto de Supabase pausado.
- Salón piloto activo con recordatorios y enlace de gestión durante una semana.

**Pruebas:** carga del cron; corte simulado de 2 h y recuperación; revisión de RLS de todas las tablas nuevas con `rls_isolation.sql`; escaneo de dependencias; revisión de logs en Vercel y Supabase buscando PII; prueba de punta a punta (reservar → consentir → recordar → reprogramar → cancelar).

**Angel debe:** decidir el paso a Vercel Pro y Supabase Pro cuando haya salones de pago (hoy: Pro US$20 por usuario/mes y US$25/mes respectivamente); revisar métricas del piloto.

---

# 7. Algoritmo de programación de recordatorios

```
[Inicio: se ejecuta cada 10 min]
│
├── 1. enqueue_reminders(): citas con status IN ('pending','confirmed')
│      y start_at > now() + 3 h, sin trabajo para ese canal
├── 2. Por cada cita y canal habilitado (flag del salón + consentimiento + dato de contacto + sin baja):
│      send_at = start_at - 24 h
│      si hora_local(send_at) < 08:00 o >= 21:00 → mover a 20:00 del día previo
│                                                  (o 08:00 si start_at es después de las 10:00)
│      si send_at < now() → si start_at > now() + 3 h enviar ya, si no: skipped
├── 3. claim_due_reminders(limit): status='queued' AND send_at <= now()
│      FOR UPDATE SKIP LOCKED  → marca 'sending'
├── 4. Para cada trabajo reclamado:
│      a. revalidar: cita sigue activa, salón no suspendido, consentimiento vigente
│      b. emitir token de gestión nuevo (expira al empezar la cita)
│      c. channel.send(): éxito → 'sent' | error temporal → reintento (1, 5, 30 min; máx. 3)
│                       | error permanente → 'failed'
├── 5. Trabajos 'sending' con locked_at > 15 min → vuelven a 'queued' (cron caído a medias)
└── 6. Respuesta 200 con conteos (sin PII)
[Fin]
```

---

# 8. Matriz de pruebas y seguridad (resumen)

| Área | Cómo se prueba | Sprint |
|---|---|---|
| Consentimiento obligatorio | SQL + UI | 8 |
| Aislamiento entre salones (todas las tablas nuevas) | `rls_isolation.sql` ampliado | 8–11 |
| Enumeración de tokens | Respuesta idéntica, rate limit | 9 |
| Idempotencia (cancelar, confirmar, enviar) | SQL + concurrencia | 9–10 |
| Anti-empalme al reprogramar | `EXCLUDE` + prueba concurrente | 9 |
| Duplicados de envío | `UNIQUE` + `SKIP LOCKED` | 10 |
| Firma de webhook | Pruebas con firma válida/inválida | 11 |
| Secretos fuera del cliente y de los logs | Revisión de `env.ts`, búsqueda de PII en logs | 10–12 |
| Fallas de terceros | Mocks (429, 5xx, timeout) | 10–11 |

---

# 9. Riesgos, límites y pendientes

- **Lo legal no es asesoría.** Las plantillas son un punto de partida; se recomienda una revisión de un abogado de protección de datos antes del piloto. El resumen de la ley proviene de despachos y no de leer el texto de la ley completa; la reforma de 2025 mantiene en lo esencial la estructura anterior, pero el reglamento y los lineamientos pueden ajustarse.
- **Cuentas de Meta**: plazos y aprobaciones no dependen del código; empezar el trámite temprano.
- **Tarifas**: las de Meta pueden cambiar cada trimestre; Resend y Supabase también. Este documento fecha sus cifras (3-dic-2026).
- **Supabase Free se pausa** tras una semana sin actividad y no incluye respaldos; con datos reales de clientes conviene Pro antes de abrir al público.
- **Vercel Hobby no es para uso comercial**: el piloto sin cobro es aceptable; con salones pagando, pasar a Pro.
- **Tasa de entrega por correo** depende del dominio verificado y de que el cliente lo capture: medir cuántos clientes lo dan.
- **Fuera de alcance de esta fase**: recordatorio a 2 h, mensajes de promoción, pagos en línea, número de WhatsApp por salón.

---

# 10. Flujo de trabajo en Claude Code para esta fase

- Plan Mode para el diseño de cada sprint; ejecución en Sonnet; exploración y pruebas en subagentes solo si Angel lo pide.
- `/clear` al cambiar de sprint; leer solo los archivos citados en cada sprint (`@ruta`).
- Antes de escribir código de Next.js leer la guía correspondiente en `node_modules/next/dist/docs/` (ver `AGENTS.md`: esta versión tiene cambios incompatibles).
- Cada sprint: rama propia, PR pequeño, migración + prueba SQL + nota en `docs/sql-review.md`.
- **No empezar el Sprint 8 hasta que Angel apruebe este plan** y responda las decisiones D1 a D3.
