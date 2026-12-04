-- Prueba: dar de baja (is_active = false) en lugar de borrar a quien renuncia.
-- Corre en una transacción y se revierte.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'dueno@b.com', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'luis@b.com', now());
INSERT INTO tenants (id, slug, name, features) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'salon-b', 'Salon B', '{"max_staff": 2}');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('dddddddd-0000-0000-0000-0000000000a1', 'dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', 'Dueño', 'dueno@b.com', 'owner'),
  ('dddddddd-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d2', 'Luis', 'luis@b.com', 'staff');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('dddddddd-0000-0000-0000-0000000000c1', 'dddddddd-0000-0000-0000-000000000001', 'Corte', 30, 100);
INSERT INTO staff_services (tenant_id, staff_id, service_id) VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-0000000000c1');
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('dddddddd-0000-0000-0000-0000000000d1', 'dddddddd-0000-0000-0000-000000000001', 'Cliente', '5512345678');
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price) VALUES
  ('dddddddd-0000-0000-0000-0000000000e1', 'dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-0000000000c1',
   'dddddddd-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-0000000000d1', now() + interval '1 day', now() + interval '1 day 30 min', 100);

DO $$
DECLARE n int; ok boolean;
BEGIN
  SET LOCAL ROLE authenticated;

  -- El dueño no puede darse de baja a sí mismo.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d1', true);
  ok := FALSE;
  BEGIN
    UPDATE tenant_members SET is_active = FALSE WHERE id = 'dddddddd-0000-0000-0000-0000000000a1';
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'CANNOT_EDIT_SELF';
  END;
  ASSERT ok, 'el dueño no debe poder darse de baja';

  -- Con cita registrada, borrar la ficha no se puede (se conserva el historial).
  ok := FALSE;
  BEGIN
    DELETE FROM tenant_members WHERE id = 'dddddddd-0000-0000-0000-0000000000a2';
  EXCEPTION WHEN foreign_key_violation THEN ok := TRUE;
  END;
  ASSERT ok, 'no debe poder borrarse a alguien con citas';

  -- Luis entra y ve la agenda.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d2', true);
  SELECT count(*) INTO n FROM appointments;
  ASSERT n = 1, 'Luis activo debe ver la agenda';
  SELECT count(*) INTO n FROM public_staff WHERE id = 'dddddddd-0000-0000-0000-0000000000a2';
  ASSERT n = 1, 'Luis activo sale en el portal';

  -- Baja por el dueño.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d1', true);
  UPDATE tenant_members SET is_active = FALSE WHERE id = 'dddddddd-0000-0000-0000-0000000000a2';

  -- Pierde el acceso al instante.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d2', true);
  ASSERT get_auth_tenant_id() IS NULL, 'dado de baja no debe tener salón';
  SELECT count(*) INTO n FROM appointments;
  ASSERT n = 0, 'dado de baja no debe ver citas';
  UPDATE appointments SET notes = 'x' WHERE id = 'dddddddd-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'dado de baja no debe modificar citas';

  -- Sale del portal y no se le puede reservar.
  RESET ROLE;
  SET LOCAL ROLE anon;
  SELECT count(*) INTO n FROM public_staff WHERE id = 'dddddddd-0000-0000-0000-0000000000a2';
  ASSERT n = 0, 'dado de baja no debe salir en el portal';
  ok := FALSE;
  BEGIN
    PERFORM * FROM book_appointment('dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-0000000000c1',
      'dddddddd-0000-0000-0000-0000000000a2', now() + interval '2 days', 'Otro', '5598765432', p_legal_version => current_legal_version());
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'STAFF_UNAVAILABLE';
  END;
  ASSERT ok, 'no debe poder reservarse con alguien dado de baja';
  RESET ROLE;
  SET LOCAL ROLE authenticated;

  -- La baja libera lugar del plan y la ficha, el historial y la cita siguen ahí.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d1', true);
  SELECT count(*) INTO n FROM tenant_members WHERE id = 'dddddddd-0000-0000-0000-0000000000a2' AND NOT is_active;
  ASSERT n = 1, 'la ficha se conserva';
  SELECT count(*) INTO n FROM appointments WHERE staff_id = 'dddddddd-0000-0000-0000-0000000000a2';
  ASSERT n = 1, 'la cita se conserva';

  -- Reasignar la cita al dueño (el dueño puede escribir cualquier cita).
  UPDATE appointments SET staff_id = 'dddddddd-0000-0000-0000-0000000000a1' WHERE id = 'dddddddd-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'el dueño debe poder reasignar';

  -- Reactivar devuelve el acceso.
  UPDATE tenant_members SET is_active = TRUE WHERE id = 'dddddddd-0000-0000-0000-0000000000a2';
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000d2', true);
  ASSERT get_auth_tenant_id() = 'dddddddd-0000-0000-0000-000000000001', 'reactivado debe recuperar el acceso';
END $$;
ROLLBACK;
