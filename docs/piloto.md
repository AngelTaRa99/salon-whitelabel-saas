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
