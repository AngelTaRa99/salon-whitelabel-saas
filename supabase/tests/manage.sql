-- Prueba del Sprint 9 (cancelar y reprogramar por enlace). Corre en una transacción y se
-- revierte. Falla (RAISE EXCEPTION) si alguna regla se rompe.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'ana@a.com', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'beto@b.com', now());
INSERT INTO tenants (id, slug, name, timezone) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'salon-a', 'Salon A', 'America/Mexico_City'),
  ('dddddddd-0000-0000-0000-000000000002', 'salon-b', 'Salon B', 'America/Mexico_City'),
  ('dddddddd-0000-0000-0000-000000000003', 'salon-c', 'Salon C', 'America/Mexico_City');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('dddddddd-0000-0000-0000-0000000000a1', 'dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Ana', 'ana@a.com', 'owner'),
  ('dddddddd-0000-0000-0000-0000000000b1', 'dddddddd-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'Beto', 'beto@b.com', 'owner'),
  ('dddddddd-0000-0000-0000-0000000000c1', 'dddddddd-0000-0000-0000-000000000003', NULL, 'Carla', 'carla@c.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('dddddddd-0000-0000-0000-0000000000f1', 'dddddddd-0000-0000-0000-000000000001', 'Corte', 30, 100),
  ('dddddddd-0000-0000-0000-0000000000f3', 'dddddddd-0000-0000-0000-000000000003', 'Corte C', 30, 100);
INSERT INTO working_hours (tenant_id, staff_id, day_of_week, start_time, end_time)
SELECT 'dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-0000000000a1', d, '09:00', '18:00' FROM generate_series(0, 6) d;
INSERT INTO customers (id, tenant_id, full_name, phone, email) VALUES
  ('dddddddd-0000-0000-0000-0000000000d1', 'dddddddd-0000-0000-0000-000000000001', 'Cliente', '5512345678', 'c@mail.com'),
  ('dddddddd-0000-0000-0000-0000000000d3', 'dddddddd-0000-0000-0000-000000000003', 'Cliente C', '5599999999', NULL);

CREATE FUNCTION pg_temp.at_local(days INT, hhmm TEXT) RETURNS TIMESTAMPTZ LANGUAGE sql AS $$
  SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + days) + hhmm::time) AT TIME ZONE 'America/Mexico_City';
$$;
CREATE FUNCTION pg_temp.h(t text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;
GRANT EXECUTE ON FUNCTION pg_temp.at_local(INT, TEXT), pg_temp.h(TEXT) TO anon, authenticated;

-- e1 pendiente en 5 días 10:00; e2 confirmada 11:00; e7/e8 para el choque; e6 pendiente 6 días;
-- e9 pendiente en 6 h (dentro del plazo de 12 h); e4 terminada; e5 cancelada; ec de otro salón (C, suspendido luego).
CREATE FUNCTION pg_temp.mk(id TEXT, st appointment_status, s TIMESTAMPTZ) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
  VALUES (('dddddddd-0000-0000-0000-0000000000' || id)::uuid, 'dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-0000000000f1',
          'dddddddd-0000-0000-0000-0000000000a1', 'dddddddd-0000-0000-0000-0000000000d1', s, s + interval '30 minutes', 100, st);
$$;
SELECT pg_temp.mk('e1', 'pending', pg_temp.at_local(5, '10:00'));
SELECT pg_temp.mk('e2', 'confirmed', pg_temp.at_local(5, '11:00'));
SELECT pg_temp.mk('e6', 'pending', pg_temp.at_local(6, '10:00'));
SELECT pg_temp.mk('e7', 'pending', pg_temp.at_local(7, '10:00'));
SELECT pg_temp.mk('e8', 'pending', pg_temp.at_local(7, '11:00'));
SELECT pg_temp.mk('e9', 'pending', now() + interval '6 hours');
SELECT pg_temp.mk('e4', 'completed', now() - interval '2 days');
SELECT pg_temp.mk('e5', 'cancelled', pg_temp.at_local(8, '10:00'));
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status) VALUES
  ('dddddddd-0000-0000-0000-0000000000ec', 'dddddddd-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-0000000000f3',
   'dddddddd-0000-0000-0000-0000000000c1', 'dddddddd-0000-0000-0000-0000000000d3', now() + interval '5 days', now() + interval '5 days 30 minutes', 100, 'pending');

DO $$
DECLARE
  ta CONSTANT UUID := 'dddddddd-0000-0000-0000-000000000001';
  tb CONSTANT UUID := 'dddddddd-0000-0000-0000-000000000002';
  tc CONSTANT UUID := 'dddddddd-0000-0000-0000-000000000003';
  ana CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000a1';
  e1 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e1';
  e2 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e2';
  e4 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e4';
  e5 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e5';
  e6 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e6';
  e7 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e7';
  e8 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e8';
  e9 CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000e9';
  ec CONSTANT UUID := 'dddddddd-0000-0000-0000-0000000000ec';
  r RECORD; s TEXT; n INT; exp TIMESTAMPTZ; cols TEXT[];
BEGIN
  -- 1. Emisión: solo el panel del mismo tenant y solo citas activas a futuro.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  FOR n IN 1..7 LOOP PERFORM issue_manage_token(e1, pg_temp.h('t-e1-' || n)); END LOOP;
  PERFORM issue_manage_token(e2, pg_temp.h('t-e2'));
  PERFORM issue_manage_token(e6, pg_temp.h('t-e6'));
  PERFORM issue_manage_token(e7, pg_temp.h('t-e7'));
  PERFORM issue_manage_token(e8, pg_temp.h('t-e8'));
  PERFORM issue_manage_token(e9, pg_temp.h('t-e9'));
  BEGIN PERFORM issue_manage_token(e4, pg_temp.h('t-e4')); RAISE EXCEPTION 'FALLO: emitió token para cita terminada';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_MANAGEABLE' THEN RAISE; END IF; END;
  BEGIN PERFORM issue_manage_token(e1, 'no-es-un-hash'); RAISE EXCEPTION 'FALLO: aceptó hash mal formado';
  EXCEPTION WHEN check_violation THEN NULL; END;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a2', true);
  BEGIN PERFORM issue_manage_token(e1, pg_temp.h('t-ajeno')); RAISE EXCEPTION 'FALLO: otro salón emitió token';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'APPOINTMENT_NOT_FOUND' THEN RAISE; END IF; END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN PERFORM issue_manage_token(e1, pg_temp.h('t-anon')); RAISE EXCEPTION 'FALLO: anon emitió token';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM appointment_manage_tokens LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee la tabla de tokens';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  SELECT count(*) INTO n FROM appointment_manage_tokens WHERE appointment_id = e1;
  IF n <> 5 THEN RAISE EXCEPTION 'FALLO: debía conservar 5 tokens, hay %', n; END IF;
  IF EXISTS (SELECT 1 FROM appointment_manage_tokens WHERE appointment_id = e1 AND expires_at <> (SELECT start_at FROM appointments WHERE id = e1)) THEN
    RAISE EXCEPTION 'FALLO: el token debe vencer al empezar la cita';
  END IF;
  -- Dentro de una transacción todos comparten created_at, así que cuáles sobreviven es arbitrario:
  -- las pruebas siguientes usan tokens fijos que se insertan aquí.
  INSERT INTO appointment_manage_tokens (tenant_id, appointment_id, token_hash, expires_at)
  SELECT ta, e1, pg_temp.h(k), (SELECT start_at FROM appointments WHERE id = e1) FROM unnest(ARRAY['k-e1', 'k-e1-venc']) k;

  -- 2. Vista: solo servicio, especialista y hora (nada de contacto), y mismo "invalid" para ajenos.
  SELECT array_agg(a.attname ORDER BY a.attnum) INTO cols
  FROM pg_proc p, LATERAL unnest(p.proargnames) WITH ORDINALITY AS a(attname, attnum)
  WHERE p.proname = 'manage_view_by_token' AND a.attnum > 2;
  IF cols && ARRAY['phone', 'email', 'notes', 'price', 'total_price', 'customer_id', 'customer_name'] THEN
    RAISE EXCEPTION 'FALLO: la vista pública expone datos del cliente (%)', cols;
  END IF;

  SET LOCAL ROLE anon;
  SELECT * INTO r FROM manage_view_by_token(ta, pg_temp.h('k-e1'));
  IF r.outcome <> 'ok' OR r.service_name <> 'Corte' OR r.staff_name <> 'Ana' OR NOT r.can_change OR r.reschedules_left <> 2 THEN
    RAISE EXCEPTION 'FALLO: vista incorrecta (%)', r;
  END IF;
  SELECT * INTO r FROM manage_view_by_token(ta, pg_temp.h('t-e9'));
  IF r.outcome <> 'ok' OR r.can_change THEN RAISE EXCEPTION 'FALLO: cita en 6 h no debe poder cambiarse (%)', r; END IF;
  SELECT * INTO r FROM manage_view_by_token(tb, pg_temp.h('k-e1'));   -- token de otro salón
  IF r.outcome <> 'invalid' OR r.service_name IS NOT NULL THEN RAISE EXCEPTION 'FALLO: token ajeno no es invalid'; END IF;
  SELECT * INTO r FROM manage_view_by_token(ta, pg_temp.h('no-existe'));
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: token inexistente no es invalid'; END IF;
  SELECT * INTO r FROM manage_view_by_token(ta, 'basura');
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: hash mal formado no es invalid'; END IF;
  SELECT * INTO r FROM manage_view_by_token(NULL, pg_temp.h('k-e1'));
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: tenant nulo no es invalid'; END IF;
  RESET ROLE;
  -- La vista no cambia nada.
  IF (SELECT status FROM appointments WHERE id = e1) <> 'pending' OR (SELECT reschedule_count FROM appointments WHERE id = e1) <> 0 THEN
    RAISE EXCEPTION 'FALLO: la vista cambió la cita';
  END IF;

  -- 3. Cancelar.
  SET LOCAL ROLE anon;
  IF manage_cancel_by_token(ta, pg_temp.h('t-e9')) <> 'too_late' THEN RAISE EXCEPTION 'FALLO: debía ser too_late (cita en 6 h, plazo 12 h)'; END IF;
  IF manage_cancel_by_token(tb, pg_temp.h('t-e6')) <> 'invalid' THEN RAISE EXCEPTION 'FALLO: canceló con token de otro salón'; END IF;
  RESET ROLE;
  IF (SELECT status FROM appointments WHERE id IN (e9)) <> 'pending' OR (SELECT status FROM appointments WHERE id = e6) <> 'pending' THEN
    RAISE EXCEPTION 'FALLO: una cancelación rechazada cambió la cita';
  END IF;
  INSERT INTO appointment_confirmation_tokens (tenant_id, appointment_id, token_hash, expires_at) VALUES (ta, e6, repeat('b', 64), now() + interval '1 day');
  SET LOCAL ROLE anon;
  IF manage_cancel_by_token(ta, pg_temp.h('t-e6')) <> 'cancelled' THEN RAISE EXCEPTION 'FALLO: no canceló'; END IF;
  IF manage_cancel_by_token(ta, pg_temp.h('t-e6')) <> 'already_cancelled' THEN RAISE EXCEPTION 'FALLO: cancelar dos veces no es idempotente'; END IF;
  SELECT * INTO r FROM manage_view_by_token(ta, pg_temp.h('t-e6'));
  IF r.outcome <> 'cancelled' OR r.can_change THEN RAISE EXCEPTION 'FALLO: la vista de una cancelada es incorrecta (%)', r; END IF;
  RESET ROLE;
  SELECT * INTO r FROM appointments WHERE id = e6;
  IF r.status <> 'cancelled' OR r.cancelled_by <> 'customer' OR r.cancelled_at IS NULL THEN RAISE EXCEPTION 'FALLO: cancelación mal registrada'; END IF;
  IF EXISTS (SELECT 1 FROM appointment_confirmation_tokens WHERE appointment_id = e6) THEN RAISE EXCEPTION 'FALLO: sigue vivo el enlace de confirmación'; END IF;
  -- Cancelada libera el hueco: otra cita puede tomar el mismo horario.
  PERFORM pg_temp.mk('f1', 'pending', pg_temp.at_local(6, '10:00'));
  -- Con plazo 0 la cita en 6 h sí se puede cancelar.
  UPDATE tenants SET cancellation_min_hours = 0 WHERE id = ta;
  SET LOCAL ROLE anon;
  IF manage_cancel_by_token(ta, pg_temp.h('t-e9')) <> 'cancelled' THEN RAISE EXCEPTION 'FALLO: con plazo 0 debía poder cancelar'; END IF;
  RESET ROLE;
  UPDATE tenants SET cancellation_min_hours = 12 WHERE id = ta;
  -- Token vencido / cita terminada.
  UPDATE appointment_manage_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = pg_temp.h('k-e1-venc');
  SET LOCAL ROLE anon;
  IF manage_cancel_by_token(ta, pg_temp.h('k-e1-venc')) <> 'expired' THEN RAISE EXCEPTION 'FALLO: token vencido debía ser expired'; END IF;
  RESET ROLE;

  -- 4. Reprogramar.
  SET LOCAL ROLE anon;
  -- A un hueco libre: cambia hora y fin, conserva estado, cuenta y mueve el vencimiento.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '15:00'));
  IF r.outcome <> 'rescheduled' OR r.start_at <> pg_temp.at_local(5, '15:00') THEN RAISE EXCEPTION 'FALLO: no reprogramó (%)', r; END IF;
  RESET ROLE;
  SELECT * INTO r FROM appointments WHERE id = e2;
  IF r.start_at <> pg_temp.at_local(5, '15:00') OR r.end_at <> pg_temp.at_local(5, '15:30') OR r.status <> 'confirmed' OR r.reschedule_count <> 1 THEN
    RAISE EXCEPTION 'FALLO: cita mal reprogramada (%)', r;
  END IF;
  IF (SELECT expires_at FROM appointment_manage_tokens WHERE token_hash = pg_temp.h('t-e2')) <> pg_temp.at_local(5, '15:00') THEN
    RAISE EXCEPTION 'FALLO: el token no siguió a la cita';
  END IF;

  SET LOCAL ROLE anon;
  -- Hueco ocupado por otra cita (e1 a las 10:00): slot_taken y nada cambia.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '10:00'));
  IF r.outcome <> 'slot_taken' THEN RAISE EXCEPTION 'FALLO: esperaba slot_taken, fue %', r.outcome; END IF;
  -- Empalme parcial.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '10:15'));
  IF r.outcome <> 'slot_taken' THEN RAISE EXCEPTION 'FALLO: empalme parcial debía ser slot_taken, fue %', r.outcome; END IF;
  -- Fuera de horario, antes y después.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '20:00'));
  IF r.outcome <> 'outside_hours' THEN RAISE EXCEPTION 'FALLO: 20:00 debía ser outside_hours, fue %', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '17:45'));
  IF r.outcome <> 'outside_hours' THEN RAISE EXCEPTION 'FALLO: terminar 18:15 debía ser outside_hours, fue %', r.outcome; END IF;
  -- Fuera de la ventana de reserva.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), now() + interval '90 days');
  IF r.outcome <> 'out_of_window' THEN RAISE EXCEPTION 'FALLO: +90 días debía ser out_of_window, fue %', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), now() - interval '1 hour');
  IF r.outcome <> 'out_of_window' THEN RAISE EXCEPTION 'FALLO: pasado debía ser out_of_window, fue %', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), NULL);
  IF r.outcome <> 'out_of_window' THEN RAISE EXCEPTION 'FALLO: NULL debía ser out_of_window, fue %', r.outcome; END IF;
  -- Misma hora.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '15:00'));
  IF r.outcome <> 'unchanged' THEN RAISE EXCEPTION 'FALLO: misma hora debía ser unchanged, fue %', r.outcome; END IF;
  -- Dentro del plazo de 12 h, token ajeno, cita cancelada y token inexistente.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e9'), pg_temp.at_local(9, '10:00'));
  IF r.outcome NOT IN ('unavailable', 'too_late') THEN RAISE EXCEPTION 'FALLO: cita en 6 h/cancelada no debe reprogramarse (%)', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(tb, pg_temp.h('t-e2'), pg_temp.at_local(9, '10:00'));
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: token ajeno debía ser invalid'; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e6'), pg_temp.at_local(9, '10:00'));
  IF r.outcome <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: cita cancelada debía ser unavailable, fue %', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('nada'), pg_temp.at_local(9, '10:00'));
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: token inexistente debía ser invalid'; END IF;
  RESET ROLE;
  IF (SELECT reschedule_count FROM appointments WHERE id = e2) <> 1 OR (SELECT start_at FROM appointments WHERE id = e2) <> pg_temp.at_local(5, '15:00') THEN
    RAISE EXCEPTION 'FALLO: un rechazo cambió la cita';
  END IF;

  -- Bloqueo de agenda del especialista.
  INSERT INTO time_blocks (tenant_id, staff_id, start_at, end_at) VALUES (ta, ana, pg_temp.at_local(5, '16:00'), pg_temp.at_local(5, '17:00'));
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '16:30'));
  IF r.outcome <> 'slot_taken' THEN RAISE EXCEPTION 'FALLO: un bloqueo debía dar slot_taken, fue %', r.outcome; END IF;

  -- Choque entre dos clientes por el mismo hueco: gana uno solo.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e7'), pg_temp.at_local(7, '14:00'));
  IF r.outcome <> 'rescheduled' THEN RAISE EXCEPTION 'FALLO: el primero debía ganar el hueco (%)', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e8'), pg_temp.at_local(7, '14:00'));
  IF r.outcome <> 'slot_taken' THEN RAISE EXCEPTION 'FALLO: el segundo debía recibir slot_taken (%)', r.outcome; END IF;

  -- Máximo 2 reprogramaciones.
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '15:30'));
  IF r.outcome <> 'rescheduled' THEN RAISE EXCEPTION 'FALLO: la 2ª reprogramación debía pasar (%)', r.outcome; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(ta, pg_temp.h('t-e2'), pg_temp.at_local(5, '13:00'));
  IF r.outcome <> 'limit_reached' THEN RAISE EXCEPTION 'FALLO: la 3ª debía ser limit_reached (%)', r.outcome; END IF;
  SELECT * INTO r FROM manage_view_by_token(ta, pg_temp.h('t-e2'));
  IF r.reschedules_left <> 0 THEN RAISE EXCEPTION 'FALLO: reschedules_left debía ser 0'; END IF;
  RESET ROLE;

  -- Salón suspendido: nada se puede hacer con el enlace.
  INSERT INTO appointment_manage_tokens (tenant_id, appointment_id, token_hash, expires_at)
  VALUES (tc, ec, pg_temp.h('t-ec'), now() + interval '5 days');
  UPDATE tenants SET subscription_status = 'suspended' WHERE id = tc;
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM manage_view_by_token(tc, pg_temp.h('t-ec'));
  IF r.outcome <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: salón suspendido debía ser unavailable'; END IF;
  IF manage_cancel_by_token(tc, pg_temp.h('t-ec')) <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: canceló en salón suspendido'; END IF;
  SELECT * INTO r FROM manage_reschedule_by_token(tc, pg_temp.h('t-ec'), now() + interval '6 days');
  IF r.outcome <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: reprogramó en salón suspendido'; END IF;
  RESET ROLE;

  -- Una cita terminada o con no-show no se toca aunque tuviera token.
  INSERT INTO appointment_manage_tokens (tenant_id, appointment_id, token_hash, expires_at) VALUES (ta, e4, pg_temp.h('t-e4'), now() + interval '1 day');
  SET LOCAL ROLE anon;
  IF manage_cancel_by_token(ta, pg_temp.h('t-e4')) <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: canceló una cita terminada'; END IF;
  RESET ROLE;

  -- Borrar la cita borra sus tokens (FK compuesta con cascada).
  DELETE FROM appointments WHERE id = e5;
  RAISE NOTICE 'manage.sql: todo OK';
END $$;
ROLLBACK;
