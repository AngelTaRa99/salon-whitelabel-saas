-- Prueba del Sprint 12: el staff solo modifica sus propias citas; el dueño, todas.
-- Corre en una transacción y se revierte.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000b1', 'owner@s.com', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'luis@s.com', now()),
  ('00000000-0000-0000-0000-0000000000b3', 'marta@s.com', now()),
  ('00000000-0000-0000-0000-0000000000b4', 'owner@t.com', now());
INSERT INTO tenants (id, slug, name) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-s', 'Salon S'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'salon-t', 'Salon T');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Dueño', 'owner@s.com', 'owner'),
  ('bbbbbbbb-0000-0000-0000-0000000000a2', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'Luis', 'luis@s.com', 'staff'),
  ('bbbbbbbb-0000-0000-0000-0000000000a3', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b3', 'Marta', 'marta@s.com', 'staff'),
  ('bbbbbbbb-0000-0000-0000-0000000000a4', 'bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b4', 'Dueño T', 'owner@t.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Corte', 30, 100);
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000d1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Cliente', '5512345678');
-- e1 es de Luis, e2 de Marta.
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
  ('bbbbbbbb-0000-0000-0000-0000000000e1', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1',
   'bbbbbbbb-0000-0000-0000-0000000000a2', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '1 day', now() + interval '1 day 30 min', 100),
  ('bbbbbbbb-0000-0000-0000-0000000000e2', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1',
   'bbbbbbbb-0000-0000-0000-0000000000a3', 'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '2 days', now() + interval '2 days 30 min', 100);

DO $$
DECLARE n int; ok boolean;
BEGIN
  SET LOCAL ROLE authenticated;

  -- Luis (staff): ve las dos citas del salón.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b2', true);
  SELECT count(*) INTO n FROM appointments;
  ASSERT n = 2, 'el staff debe ver toda la agenda del salón, vio ' || n;
  ASSERT get_auth_member_id() = 'bbbbbbbb-0000-0000-0000-0000000000a2', 'get_auth_member_id incorrecto';

  -- Modifica la suya.
  UPDATE appointments SET notes = 'mía' WHERE id = 'bbbbbbbb-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'el staff debe poder modificar su cita';
  -- No la de Marta (RLS la filtra: 0 filas).
  UPDATE appointments SET notes = 'ajena' WHERE id = 'bbbbbbbb-0000-0000-0000-0000000000e2';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'el staff no debe poder modificar la cita de otro';
  -- No puede pasarle su cita a otro especialista.
  ok := FALSE;
  BEGIN
    UPDATE appointments SET staff_id = 'bbbbbbbb-0000-0000-0000-0000000000a3' WHERE id = 'bbbbbbbb-0000-0000-0000-0000000000e1';
  EXCEPTION WHEN insufficient_privilege THEN ok := TRUE;
  END;
  ASSERT ok, 'el staff no debe poder reasignar su cita a otro';
  -- Crear: solo para sí mismo.
  INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
    ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a2',
     'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '3 days', now() + interval '3 days 30 min', 100);
  ok := FALSE;
  BEGIN
    INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
      ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a3',
       'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '4 days', now() + interval '4 days 30 min', 100);
  EXCEPTION WHEN insufficient_privilege THEN ok := TRUE;
  END;
  ASSERT ok, 'el staff no debe poder crear citas para otro';
  -- Tokens de WhatsApp: los suyos sí, los ajenos no.
  PERFORM issue_manage_token('bbbbbbbb-0000-0000-0000-0000000000e1', encode(sha256('hash-luis'::bytea),'hex'));
  ok := FALSE;
  BEGIN
    PERFORM issue_manage_token('bbbbbbbb-0000-0000-0000-0000000000e2', encode(sha256('hash-ajeno'::bytea),'hex'));
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'APPOINTMENT_NOT_FOUND';
  END;
  ASSERT ok, 'issue_manage_token debe rechazar citas ajenas';
  ok := FALSE;
  BEGIN
    PERFORM issue_confirmation_token('bbbbbbbb-0000-0000-0000-0000000000e2', encode(sha256('hash-ajeno2'::bytea),'hex'));
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'APPOINTMENT_NOT_FOUND';
  END;
  ASSERT ok, 'issue_confirmation_token debe rechazar citas ajenas';
  PERFORM issue_confirmation_token('bbbbbbbb-0000-0000-0000-0000000000e1', encode(sha256('hash-luis2'::bytea),'hex'));

  -- Dueño: modifica y crea para cualquiera de su salón.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  UPDATE appointments SET notes = 'del dueño' WHERE id = 'bbbbbbbb-0000-0000-0000-0000000000e2';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'el dueño debe poder modificar cualquier cita';
  INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
    ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a3',
     'bbbbbbbb-0000-0000-0000-0000000000d1', now() + interval '5 days', now() + interval '5 days 30 min', 100);
  PERFORM issue_manage_token('bbbbbbbb-0000-0000-0000-0000000000e2', encode(sha256('hash-dueno'::bytea),'hex'));

  -- Dueño de otro salón: no ve ni toca nada.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b4', true);
  SELECT count(*) INTO n FROM appointments;
  ASSERT n = 0, 'otro salón no debe ver citas';
  UPDATE appointments SET notes = 'x' WHERE id = 'bbbbbbbb-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'otro salón no debe modificar citas';
END $$;
ROLLBACK;
