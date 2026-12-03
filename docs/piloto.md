# Piloto: onboarding del salón "cliente cero"

## Antes de abrir
- [ ] Migraciones 1 a 4 aplicadas (ver README) y **sin** correr `supabase/seed.sql` en producción.
- [ ] Dominio y comodín funcionando (`docs/despliegue.md`).
- [ ] Contraseña de superadmin segura y guardada.

## Alta del salón
1. `/superadmin` → *Nuevo salón*: nombre, slug, zona horaria, estado `trialing`.
2. Crea en Supabase (*Authentication → Users → Add user*, con *Auto Confirm*) al dueño con el **mismo email** de su ficha de dueño.
3. El dueño entra en `<slug>.tudominio.com/admin/login`.
4. El dueño captura: servicios (duración, precio, buffer), personal con sus servicios y horario semanal, y el WhatsApp del salón.
5. Logo y colores: el dueño en `/admin/marca` (o tú desde la ficha del salón en `/superadmin`).
6. Personal: cada quien activa su acceso en `/admin/login?modo=activar`.

## Prueba de humo (con el dueño)
- [ ] Reservar desde un celular en `/` del salón; la cita aparece en la agenda.
- [ ] Confirmar, iniciar y terminar la cita; registrar el cobro en Caja.
- [ ] Botón de WhatsApp abre con el mensaje correcto.
- [ ] El personal no ve Caja ni Servicios.

## Concurrencia
Con Node 20+ y el id del salón, un servicio, un especialista y un horario libre dentro de su horario:

```bash
NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
node scripts/concurrency-test.mjs <tenant_id> <service_id> <staff_id> 2026-12-10T16:00:00Z 10
```

Debe imprimir `PASÓ` (1 reserva confirmada, 9 con `SLOT_TAKEN`). Para obtener los ids:
`select t.id, s.id, m.id from tenants t, services s, tenant_members m where t.slug='<slug>' and s.tenant_id=t.id and m.tenant_id=t.id;`
La prueba deja una cita; bórrala en el SQL Editor: `delete from appointments where customer_id in (select id from customers where full_name like 'PRUEBA CONCURRENCIA%');` y luego `delete from customers where full_name like 'PRUEBA CONCURRENCIA%';` (verifica antes con `select`).

## Primera semana
- Revisa a diario agenda y caja con el dueño; anota fricciones de UX.
- Revisa los logs de Vercel y de Supabase en busca de errores.

## Recordatorios y gestión de cita (Sprints 8 a 10)
Antes: migraciones 8, 9 y 10 aplicadas y `docs/recordatorios.md` completo (Resend, variables, pg_cron). Datos legales del salón completos y términos aceptados por el dueño (panel → Legal). Recordatorios encendidos (panel → Recordatorios).

### Prueba de punta a punta (con el dueño, en celular)
- [ ] Reservar con correo propio, aceptar aviso y términos, marcar "quiero recordatorio". Ver la cita en la agenda.
- [ ] Reservar otra **sin** marcar la casilla: no debe llegar recordatorio.
- [ ] La cita de mañana (entre 3 y 24 h adelante): esperar un ciclo (máx. 10 min, entre 8:00 y 20:59) y recibir el correo. Revisar que no caiga en spam, que el nombre del salón y la hora sean correctos y que el enlace abra en el celular.
- [ ] Desde el enlace: **cambiar** la cita a otro horario (llega al panel en vivo) y verificar que se programa un recordatorio nuevo con la hora correcta si aún faltan más de 3 h.
- [ ] Desde el enlace: **cancelar**; el horario queda libre en la reserva pública y la agenda la muestra como cancelada.
- [ ] Intentar cancelar con menos de 12 h: debe decir que ya pasó el plazo y ofrecer WhatsApp.
- [ ] Enlace de **baja** del correo: confirmar y comprobar que una nueva cita del mismo cliente ya no genera recordatorio.
- [ ] Abrir `/privacidad` y `/terminos` del salón: datos del responsable correctos.

### Medición durante la semana de piloto
```sql
-- Entrega y fallos de los recordatorios (por día)
select date_trunc('day', created_at) as dia, status, count(*)
from reminder_jobs where tenant_id = '<tenant_id>' group by 1, 2 order by 1 desc, 2;

-- Cancelaciones y reprogramaciones hechas por el cliente
select count(*) filter (where cancelled_by = 'customer') as cancel_cliente,
       count(*) filter (where reschedule_count > 0) as reprogramadas,
       count(*) filter (where status = 'no_show') as no_shows,
       count(*) as total
from appointments where tenant_id = '<tenant_id>' and start_at > now() - interval '7 days';

-- ¿Cuántos clientes dejaron correo y aceptaron recordatorios?
select count(*) filter (where email is not null) as con_correo,
       count(distinct k.customer_id) filter (where k.accepted) as aceptaron
from customers c left join consents k on k.customer_id = c.id and k.purpose = 'reminders_email'
where c.tenant_id = '<tenant_id>';
```
Comparar los no-shows de la semana con las semanas anteriores al piloto. Si hay `failed`, ver `docs/runbook.md`.

