# Runbook: qué hacer cuando algo falla

Todas las consultas se corren en Supabase → SQL Editor. Nada de esto muestra contenido de correos; los trabajos solo guardan estado y un motivo corto.

## Revisión rápida (1 minuto)
```sql
-- ¿El cron está corriendo? (debe haber una fila cada ~10 min con status = 'succeeded')
select start_time, status, left(return_message, 80) from cron.job_run_details order by start_time desc limit 5;
-- ¿La app respondió? (200 = bien, 401 = secreto distinto, 503 = faltan variables en Vercel)
select created, status_code, timed_out from net._http_response order by created desc limit 5;
-- Estado de los recordatorios de las últimas 24 h
select status, count(*) from reminder_jobs where created_at > now() - interval '24 hours' group by status;
```

## 1. El cron no corre o no llega a la app
| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| No hay filas nuevas en `cron.job_run_details` | `pg_cron` apagado, trabajo borrado o proyecto pausado | Ver el punto 3; si falta el trabajo, repetir el paso 4 de `docs/recordatorios.md` |
| `status_code` 401 | `CRON_SECRET` de Vercel ≠ el de Vault | Poner el mismo valor en ambos lados y volver a desplegar Vercel |
| `status_code` 503 | Falta `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `RESEND_API_KEY` o `REMINDER_FROM_EMAIL` en Vercel | Agregarla y volver a desplegar |
| `timed_out` verdadero | La app tardó (Vercel lento) | Se reintenta solo en el siguiente ciclo |

**Recuperación tras un corte:** no hace falta hacer nada. Al volver, el siguiente ciclo envía solo los recordatorios que todavía cumplen las reglas (cita entre 3 h y 24 h adelante, de 8:00 a 20:59 hora del salón, tope diario). Las citas que ya pasaron o están muy cerca se omiten, así que no hay envíos masivos tardíos (probado en `supabase/tests/hardening.sql`). Un trabajo que quedó en "enviando" regresa a la cola a los 15 minutos.

## 2. Resend caído o rechazando
- Los errores temporales (429, 5xx, sin red) se reintentan 3 veces (1, 5 y 30 min) y luego quedan `failed`.
- Ver motivos: `select last_error, count(*) from reminder_jobs where status = 'failed' and created_at > now() - interval '24 hours' group by 1;`
  - `resend_401` / `resend_403`: API key inválida o dominio sin verificar → revisar la key y el dominio en Resend.
  - `resend_422`: dirección o remitente inválido (un caso aislado es un correo mal escrito del cliente).
  - `resend_429`: límite del plan (100 al día en Free) → bajar `REMINDER_DAILY_LIMIT` o pasar a Pro.
  - `network`: Resend sin respuesta → esperar y revisar status.resend.com.
- Los `failed` no se reenvían solos (la cita puede estar cerca). Si el problema duró horas y quieres reintentar: `update reminder_jobs set status = 'queued', attempts = 0, send_at = now(), last_error = null where status = 'failed' and created_at > now() - interval '6 hours';` (el siguiente ciclo revalida cada cita antes de enviar).

## 3. Proyecto de Supabase pausado (plan Free, una semana sin actividad)
- Síntoma: la app no carga datos y el cron no corre. En el panel de Supabase aparece "Paused".
- Acción: *Restore project*. Las citas y datos no se pierden. Tras restaurar, comprobar que `cron.job` sigue teniendo `send-reminders` (`select jobname, schedule, active from cron.job;`).
- Prevención: con salones reales usar Supabase Pro (respaldos diarios y sin pausa).

## 4. Se filtró un secreto
- `CRON_SECRET`: generar uno nuevo; cambiarlo en Vercel y en Vault (`select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), 'NUEVO');`) y volver a desplegar. Los enlaces de baja de correos ya enviados dejan de servir (dar de baja manualmente a quien lo pida).
- `RESEND_API_KEY`: revocarla en Resend, crear otra y actualizar Vercel.
- `SUPABASE_SERVICE_ROLE_KEY`: rotar en Supabase (Project Settings → API) y actualizar Vercel de inmediato. Esa llave se salta RLS: tratarlo como urgente.

## 5. Un cliente pide que no le escriban o que borren sus datos
- Baja de recordatorios: el cliente usa el enlace del correo. Si no puede, el salón no tiene botón aún: en SQL, `insert into consents (tenant_id, customer_id, purpose, document_version, accepted) values ('<tenant>', '<cliente>', 'reminders_email', current_legal_version(), false);`
- Borrado (derecho de cancelación): el dueño usa **Eliminar sus datos personales** en la ficha del cliente (panel → Clientes). Conserva las citas y la caja sin datos personales.
- El responsable es el salón; la plataforma es encargada: reenviar la solicitud al correo de privacidad del salón.

## 6. Un salón se queja de recordatorios que no llegan
1. ¿Tiene encendido *Recordatorios* y sus datos legales completos? (panel → Recordatorios).
2. En la pantalla Recordatorios ver el estado y el motivo (omitido por falta de permiso del cliente, sin correo, faltaba poco, etc.).
3. ¿El cliente puso correo y marcó la casilla al reservar? Sin eso no se envía (es la regla legal).
4. Revisar spam y que el dominio tenga SPF, DKIM y DMARC en verde en Resend.

## 7. Pausar todo
`select cron.unschedule('send-reminders');` (reanudar repitiendo el paso 4 de `docs/recordatorios.md`). Pausar un solo salón: apagar su interruptor en el panel.
