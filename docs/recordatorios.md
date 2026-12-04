# Recordatorios por correo: puesta en marcha y operación

Cómo funciona: cada ~10 minutos `pg_cron` (Supabase) llama por HTTPS a `POST /api/cron/reminders` de la app con un secreto. La app reclama los recordatorios pendientes (`claim_reminders`), arma el correo con un enlace para cancelar o cambiar la cita y otro de baja, lo envía con Resend y registra el resultado.

Reglas: un recordatorio por cita, entre 24 h y 3 h antes; solo clientes que lo pidieron al reservar; solo de 8:00 a 20:59 hora del salón; tope diario de 100 correos para toda la plataforma (`REMINDER_DAILY_LIMIT`).

## 1. Resend (correo)
1. Crea cuenta en resend.com (plan Free: 3,000 correos al mes y 100 al día; sobra para empezar).
2. Domains → Add domain con un dominio tuyo (puede ser un subdominio, p. ej. `mail.tu-dominio.com`). Agrega en tu DNS los registros que muestra Resend (SPF y DKIM) y espera a "Verified". Recomendado: agrega también DMARC (`_dmarc` TXT `v=DMARC1; p=none; rua=mailto:tu-correo`).
3. API Keys → Create con permiso **Sending access** limitado a ese dominio. Cópiala una sola vez.

## 2. Variables en Vercel (Production)
| Variable | Valor |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role` (secreta: nunca en el navegador ni en el chat) |
| `CRON_SECRET` | `openssl rand -base64 32` |
| `RESEND_API_KEY` | la de Resend |
| `REMINDER_FROM_EMAIL` | `Recordatorios <citas@mail.tu-dominio.com>` (del dominio verificado) |

Vuelve a desplegar después de agregarlas. Sin ellas la ruta responde 503 y no se envía nada.

## 3. Base de datos
1. Aplica `supabase/migrations/20261211000000_sprint10_recordatorios.sql` (SQL Editor).
2. Database → Extensions: activa `pg_cron` y `pg_net`.
3. Guarda el secreto en Vault (SQL Editor, una vez; usa el mismo valor de `CRON_SECRET`):
   ```sql
   select vault.create_secret('PEGA_AQUI_EL_CRON_SECRET', 'cron_secret');
   select vault.create_secret('https://TU-DOMINIO-DE-LA-PLATAFORMA', 'app_base_url');
   ```
4. Programa la llamada cada 10 minutos:
   ```sql
   select cron.schedule(
     'send-reminders', '*/10 * * * *',
     $$ select net.http_post(
          url     := (select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url') || '/api/cron/reminders',
          headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
          timeout_milliseconds := 30000
        ) $$);
   ```
   `app_base_url` es el dominio de la plataforma (el mismo de `NEXT_ROOT_DOMAIN`), sin barra final.

## 4. Encender por salón
En el panel del dueño: **Recordatorios** → activar. Pide tener completos los datos de **Legal**. Los clientes ven la casilla "Quiero recibir un recordatorio por correo" al reservar.

## Prueba rápida
1. Con un salón con recordatorios activos, reserva una cita para mañana dentro de las próximas 24 h (menos de 24 h y más de 3 h) con tu correo y la casilla marcada.
2. Espera un ciclo (≤ 10 min, y entre 8:00 y 20:59 hora del salón) o llama a mano: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://TU-DOMINIO/api/cron/reminders` (responde solo conteos).
3. Revisa el correo, el enlace de gestión y el de baja; en el panel, Recordatorios muestra el estado.

## Operación
- Ver ejecuciones del cron: `select * from cron.job_run_details order by start_time desc limit 20;` y respuestas HTTP: `select * from net._http_response order by created desc limit 20;`.
- Pausar todo: `select cron.unschedule('send-reminders');`. Pausar un salón: apagarlo en su panel.
- Un envío en `failed` (después de 3 intentos) muestra el motivo corto en `reminder_jobs.last_error` (`resend_422` = dirección o dominio rechazado; `resend_401/403` = API key o dominio; `network` = sin respuesta).
- Rotar `CRON_SECRET`: cambia Vercel y Vault a la vez. Ojo: los enlaces de baja de correos ya enviados dejan de funcionar (el salón puede dar de baja al cliente manualmente).
- No se guarda el contenido de los correos ni se registran direcciones en logs.

## Avisos de cita nueva (Sprint 11)
Cada reserva nueva del portal manda un correo al dueño y al especialista asignado (si es la misma persona, uno solo), usando las mismas variables de Resend (`RESEND_API_KEY`, `REMINDER_FROM_EMAIL`). Requiere aplicar `supabase/migrations/20261212000000_sprint11_avisos_cita_nueva.sql` en el SQL Editor (solo agrega una función). Si falta alguna variable o la migración, la reserva funciona igual y simplemente no sale el aviso. En modo prueba (`onboarding@resend.dev`) Resend solo entrega a tu propio correo.

En el panel, el botón **Activar avisos de cita** (abajo a la derecha de la agenda) enciende sonido y notificación del navegador cuando entra una cita; se recuerda por dispositivo. Solo suena con el panel abierto.
