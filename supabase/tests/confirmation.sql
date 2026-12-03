-- Prueba del Sprint 6 (confirmación por enlace). Corre en una transacción y se revierte.
-- Falla (RAISE EXCEPTION) si alguna regla se rompe.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000b1', 'owner@a.com', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'owner@b.com', now());
INSERT INTO tenants (id, slug, name) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-a', 'Salon A'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'salon-b', 'Salon B');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Owner A', 'owner@a.com', 'owner'),
  ('bbbbbbbb-0000-0000-0000-0000000000a2', 'bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', 'Owner B', 'owner@b.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Corte', 30, 100);
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000d1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Cliente', '5512345678');
-- e1, e2, e3: pendientes a futuro; e4: cancelada.
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000e1', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '2 days', now() + interval '2 days 30 min', 100, 'pending'),
  ('bbbbbbbb-0000-0000-0000-0000000000e2', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '3 days', now() + interval '3 days 30 min', 100, 'pending'),
  ('bbbbbbbb-0000-0000-0000-0000000000e3', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '30 days', now() + interval '30 days 30 min', 100, 'pending'),
  ('bbbbbbbb-0000-0000-0000-0000000000e4', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '4 days', now() + interval '4 days 30 min', 100, 'cancelled');

CREATE FUNCTION pg_temp.h(t text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

DO $$
DECLARE
  ta uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  tb uuid := 'bbbbbbbb-0000-0000-0000-000000000002';
  e1 uuid := 'bbbbbbbb-0000-0000-0000-0000000000e1';
  e2 uuid := 'bbbbbbbb-0000-0000-0000-0000000000e2';
  e3 uuid := 'bbbbbbbb-0000-0000-0000-0000000000e3';
  e4 uuid := 'bbbbbbbb-0000-0000-0000-0000000000e4';
  r record; exp timestamptz; n int; st text;
BEGIN
  -- Emisión: solo el panel del mismo tenant, y solo citas pendientes.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  PERFORM issue_confirmation_token(e1, pg_temp.h('tok-e1'));
  PERFORM issue_confirmation_token(e2, pg_temp.h('tok-e2'));
  exp := issue_confirmation_token(e3, pg_temp.h('tok-e3'));
  -- Cita en 30 días: vence a los 7 días; cita en 2 días: vence al empezar.
  IF exp > now() + interval '7 days 1 minute' OR exp < now() + interval '6 days' THEN RAISE EXCEPTION 'FALLO: vencimiento esperado ~7 días, fue %', exp; END IF;
  RESET ROLE;
  SELECT expires_at INTO exp FROM appointment_confirmation_tokens WHERE token_hash = pg_temp.h('tok-e1');
  IF exp > now() + interval '2 days 1 minute' THEN RAISE EXCEPTION 'FALLO: debe vencer al empezar la cita (%)', exp; END IF;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM issue_confirmation_token(e4, pg_temp.h('tok-e4'));
    RAISE EXCEPTION 'FALLO: emitió token para cita cancelada';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_CONFIRMABLE' THEN RAISE; END IF; END;
  BEGIN
    PERFORM issue_confirmation_token(e1, 'no-es-un-hash');
    RAISE EXCEPTION 'FALLO: aceptó un hash mal formado';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- El owner de otro salón no puede emitir tokens para citas ajenas.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b2', true);
  BEGIN
    PERFORM issue_confirmation_token(e1, pg_temp.h('tok-ajeno'));
    RAISE EXCEPTION 'FALLO: emitió token para cita de otro tenant';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'APPOINTMENT_NOT_FOUND' THEN RAISE; END IF; END;
  -- Los usuarios del panel tampoco leen la tabla de tokens.
  BEGIN
    PERFORM count(*) FROM appointment_confirmation_tokens;
    RAISE EXCEPTION 'FALLO: authenticated lee la tabla de tokens';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- Sin sesión (anon) no se emiten tokens ni se toca la tabla.
  SET LOCAL ROLE anon;
  PERFORM set_config('request.uid', '', true);
  BEGIN
    PERFORM issue_confirmation_token(e1, pg_temp.h('tok-anon'));
    RAISE EXCEPTION 'FALLO: anon emitió un token';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM count(*) FROM appointment_confirmation_tokens;
    RAISE EXCEPTION 'FALLO: anon lee la tabla de tokens';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE appointments SET status = 'confirmed' WHERE id = e1;
    RAISE EXCEPTION 'FALLO: anon actualiza citas directamente';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Token inexistente, mal formado, o de otro salón: siempre 'invalid', sin datos.
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('no-existe'), true);
  IF r.outcome <> 'invalid' OR r.service_name IS NOT NULL OR r.start_at IS NOT NULL THEN RAISE EXCEPTION 'FALLO: token inexistente: %', r.outcome; END IF;
  SELECT * INTO r FROM confirmation_by_token(ta, 'abc', true);
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: hash mal formado: %', r.outcome; END IF;
  SELECT * INTO r FROM confirmation_by_token(NULL, NULL, true);
  IF r.outcome <> 'invalid' THEN RAISE EXCEPTION 'FALLO: nulos: %', r.outcome; END IF;
  SELECT * INTO r FROM confirmation_by_token(tb, pg_temp.h('tok-e1'), true);
  IF r.outcome <> 'invalid' OR r.service_name IS NOT NULL THEN RAISE EXCEPTION 'FALLO: token de otro tenant: %', r.outcome; END IF;
  RESET ROLE;
  SELECT status::text INTO st FROM appointments WHERE id = e1;
  IF st <> 'pending' THEN RAISE EXCEPTION 'FALLO: un intento inválido cambió la cita (%)', st; END IF;

  SET LOCAL ROLE anon;
  -- Vista previa: no cambia nada y solo devuelve datos de esa cita.
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e1'), false);
  IF r.outcome <> 'pending' OR r.service_name <> 'Corte' OR r.staff_name <> 'Owner A' THEN RAISE EXCEPTION 'FALLO: vista previa: %', r.outcome; END IF;
  RESET ROLE;
  SELECT status::text INTO st FROM appointments WHERE id = e1;
  IF st <> 'pending' THEN RAISE EXCEPTION 'FALLO: la vista previa confirmó la cita'; END IF;

  -- Confirmar: pasa a confirmed; repetir es idempotente.
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e1'), true);
  IF r.outcome <> 'confirmed' THEN RAISE EXCEPTION 'FALLO: confirmar: %', r.outcome; END IF;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e1'), true);
  IF r.outcome <> 'already_confirmed' THEN RAISE EXCEPTION 'FALLO: idempotencia: %', r.outcome; END IF;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e1'), false);
  IF r.outcome <> 'already_confirmed' THEN RAISE EXCEPTION 'FALLO: vista tras confirmar: %', r.outcome; END IF;
  RESET ROLE;
  SELECT status::text INTO st FROM appointments WHERE id = e1;
  IF st <> 'confirmed' THEN RAISE EXCEPTION 'FALLO: estado final %', st; END IF;
  -- El token de e1 no sirve para otra cita.
  SELECT status::text INTO st FROM appointments WHERE id = e2;
  IF st <> 'pending' THEN RAISE EXCEPTION 'FALLO: confirmó otra cita'; END IF;

  -- Si el salón ya avanzó la cita, el enlace no la revierte ni la expone.
  UPDATE appointments SET status = 'cancelled' WHERE id = e2;
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e2'), true);
  IF r.outcome <> 'unavailable' OR r.service_name IS NOT NULL THEN RAISE EXCEPTION 'FALLO: cita cancelada: %', r.outcome; END IF;
  RESET ROLE;
  SELECT status::text INTO st FROM appointments WHERE id = e2;
  IF st <> 'cancelled' THEN RAISE EXCEPTION 'FALLO: reactivó una cita cancelada'; END IF;

  -- Vencimiento y salón suspendido.
  UPDATE appointment_confirmation_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = pg_temp.h('tok-e3');
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e3'), true);
  IF r.outcome <> 'expired' OR r.start_at IS NOT NULL THEN RAISE EXCEPTION 'FALLO: token vencido: %', r.outcome; END IF;
  RESET ROLE;
  UPDATE appointment_confirmation_tokens SET expires_at = now() + interval '1 day' WHERE token_hash = pg_temp.h('tok-e3');
  UPDATE tenants SET subscription_status = 'suspended' WHERE id = ta;
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM confirmation_by_token(ta, pg_temp.h('tok-e3'), true);
  IF r.outcome <> 'unavailable' THEN RAISE EXCEPTION 'FALLO: salón suspendido: %', r.outcome; END IF;
  RESET ROLE;
  UPDATE tenants SET subscription_status = 'active' WHERE id = ta;

  -- Se conservan solo los 5 tokens más recientes por cita.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  FOR i IN 1..7 LOOP PERFORM issue_confirmation_token(e3, pg_temp.h('rot-' || i)); END LOOP;
  RESET ROLE;
  SELECT count(*) INTO n FROM appointment_confirmation_tokens WHERE appointment_id = e3;
  IF n <> 5 THEN RAISE EXCEPTION 'FALLO: esperaba 5 tokens, hay %', n; END IF;
END $$;

ROLLBACK;
SELECT 'confirmation.sql OK' AS resultado;
