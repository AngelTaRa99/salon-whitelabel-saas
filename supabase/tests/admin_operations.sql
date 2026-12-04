-- Prueba del Sprint 3 (panel). Corre en una transacción y se revierte.
-- Falla (RAISE EXCEPTION) si alguna regla se rompe.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.com', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'staff@a.com', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'sinconfirmar@a.com', NULL),
  ('00000000-0000-0000-0000-0000000000a4', 'nadie@x.com', now());
INSERT INTO tenants (id, slug, name, features) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A', '{"max_staff": 3}');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Owner A', 'owner@a.com', 'owner'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', NULL, 'Staff A', 'Staff@A.com', 'staff'),
  ('aaaaaaaa-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001', NULL, 'Sin confirmar', 'sinconfirmar@a.com', 'staff');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corte', 30, 100);
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Cliente', '5512345678');
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1',
   'aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-0000000000d1', now() + interval '1 day', now() + interval '1 day 30 min', 100);

DO $$
DECLARE n int; t uuid;
BEGIN
  SET LOCAL ROLE authenticated;

  -- Activación de acceso: email confirmado y ficha libre (sin importar mayúsculas).
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a2', true);
  t := claim_membership();
  IF t IS DISTINCT FROM 'aaaaaaaa-0000-0000-0000-000000000001' THEN RAISE EXCEPTION 'FALLO: staff no pudo activar su acceso'; END IF;
  IF get_auth_role() IS DISTINCT FROM 'staff' THEN RAISE EXCEPTION 'FALLO: rol tras activar'; END IF;
  -- Idempotente.
  IF claim_membership() IS DISTINCT FROM t THEN RAISE EXCEPTION 'FALLO: claim no idempotente'; END IF;

  -- Sin email confirmado no se vincula.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a3', true);
  IF claim_membership() IS NOT NULL THEN RAISE EXCEPTION 'FALLO: vinculó un email sin confirmar'; END IF;
  -- Sin ficha no hay salón.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a4', true);
  IF claim_membership() IS NOT NULL THEN RAISE EXCEPTION 'FALLO: vinculó un email sin ficha'; END IF;

  -- Staff: puede mover el estado de SU cita (la e1 es de Staff A) por transiciones válidas.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a2', true);
  UPDATE appointments SET status = 'confirmed' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION 'FALLO: staff no pudo confirmar'; END IF;
  BEGIN
    UPDATE appointments SET status = 'pending' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
    RAISE EXCEPTION 'FALLO: permitió confirmed -> pending';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_TRANSITION' THEN RAISE; END IF;
  END;
  UPDATE appointments SET status = 'in_progress' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
  UPDATE appointments SET status = 'completed' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
  BEGIN
    UPDATE appointments SET status = 'cancelled' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
    RAISE EXCEPTION 'FALLO: permitió completed -> cancelled';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_TRANSITION' THEN RAISE; END IF;
  END;
  -- Las citas no se borran desde el panel.
  BEGIN
    DELETE FROM appointments WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000e1';
    RAISE EXCEPTION 'FALLO: borró una cita';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- Una cita del panel no nace "completada".
  BEGIN
    INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000a2',
            'aaaaaaaa-0000-0000-0000-0000000000d1', now() + interval '2 day', now() + interval '2 day 30 min', 100, 'completed');
    RAISE EXCEPTION 'FALLO: insertó cita completada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_TRANSITION' THEN RAISE; END IF;
  END;
  -- Staff no administra personal.
  UPDATE tenant_members SET commission_rate = 50 WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a2';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'FALLO: staff editó personal'; END IF;

  -- Owner: no puede escribir user_id.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  BEGIN
    UPDATE tenant_members SET user_id = '00000000-0000-0000-0000-0000000000a4' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a3';
    RAISE EXCEPTION 'FALLO: owner escribió user_id';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- No puede quitarse el acceso ni el rol.
  BEGIN
    UPDATE tenant_members SET role = 'staff' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a1';
    RAISE EXCEPTION 'FALLO: owner se quitó el rol';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'CANNOT_EDIT_SELF' THEN RAISE; END IF;
  END;
  -- Sí puede editar su nombre.
  UPDATE tenant_members SET full_name = 'Owner A2' WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a1';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION 'FALLO: owner no pudo editar su nombre'; END IF;

  -- Límite max_staff = 3 (ya hay 3 activos).
  BEGIN
    INSERT INTO tenant_members (tenant_id, full_name, email, role)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Cuarta', 'cuarta@a.com', 'staff');
    RAISE EXCEPTION 'FALLO: superó max_staff';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'MAX_STAFF_REACHED' THEN RAISE; END IF;
  END;
  -- Inactiva sí se puede crear; activarla no.
  INSERT INTO tenant_members (id, tenant_id, full_name, email, role, is_active)
  VALUES ('aaaaaaaa-0000-0000-0000-0000000000a5', 'aaaaaaaa-0000-0000-0000-000000000001', 'Cuarta', 'cuarta@a.com', 'staff', false);
  BEGIN
    UPDATE tenant_members SET is_active = true WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a5';
    RAISE EXCEPTION 'FALLO: activó por encima de max_staff';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'MAX_STAFF_REACHED' THEN RAISE; END IF;
  END;
  -- Al desactivar a alguien se libera el lugar.
  UPDATE tenant_members SET is_active = false WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a3';
  UPDATE tenant_members SET is_active = true WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000a5';

  RESET ROLE;
  RAISE NOTICE 'Panel OK';
END $$;
ROLLBACK;
