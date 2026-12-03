-- Prueba del Sprint 4 (caja y superadmin). Corre en una transacción y se revierte.
-- Falla (RAISE EXCEPTION) si alguna regla se rompe.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.com', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'staff@a.com', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'super@x.com', now());
INSERT INTO tenants (id, slug, name, features) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A', '{"max_staff": 3, "cash_control": true}'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-b', 'Salon B', '{"max_staff": 3, "cash_control": false}'),
  ('eeeeeeee-0000-0000-0000-000000000001', 'plataforma', 'Plataforma', '{}');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Owner A', 'owner@a.com', 'owner'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'Staff A', 'staff@a.com', 'staff'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Owner B', 'owner@b.com', 'owner'),
  ('eeeeeeee-0000-0000-0000-0000000000e1', 'eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'Super', 'super@x.com', 'superadmin');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corte', 30, 200);
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Cliente', '6621234567');
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1',
   'aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-0000000000d1', now(), now() + interval '30 min', 200, 'completed'),
  ('aaaaaaaa-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1',
   'aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-0000000000d1', now() + interval '1 day', now() + interval '1 day 30 min', 200, 'confirmed');

DO $$
DECLARE n INT; v UUID;
BEGIN
  SET LOCAL ROLE authenticated;

  -- Staff no ve ni escribe la caja.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a2', true);
  BEGIN
    INSERT INTO cash_movements (tenant_id, performed_by, type, amount, concept)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000a2', 'expense', 10, 'x');
    RAISE EXCEPTION 'FALLO: staff escribió en la caja';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  -- Owner: gasto normal.
  INSERT INTO cash_movements (tenant_id, performed_by, type, amount, concept)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'expense', 50, 'Insumos');
  -- No puede registrar a nombre de otra persona.
  BEGIN
    INSERT INTO cash_movements (tenant_id, performed_by, type, amount, concept)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000a2', 'expense', 10, 'x');
    RAISE EXCEPTION 'FALLO: registró a nombre de otro';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_CASH_MOVEMENT' THEN RAISE; END IF;
  END;
  -- Cobro de cita terminada: sí; segundo cobro: no.
  INSERT INTO cash_movements (tenant_id, appointment_id, performed_by, type, amount, concept)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'income', 200, 'Corte');
  BEGIN
    INSERT INTO cash_movements (tenant_id, appointment_id, performed_by, type, amount, concept)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'income', 200, 'Corte');
    RAISE EXCEPTION 'FALLO: cobró dos veces';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- Cita no terminada: no se cobra.
  BEGIN
    INSERT INTO cash_movements (tenant_id, appointment_id, performed_by, type, amount, concept)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'income', 200, 'Corte');
    RAISE EXCEPTION 'FALLO: cobró una cita sin terminar';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_CASH_MOVEMENT' THEN RAISE; END IF;
  END;
  -- Los movimientos no se editan, pero sí se borran.
  BEGIN
    UPDATE cash_movements SET amount = 1;
    RAISE EXCEPTION 'FALLO: editó un movimiento';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM cash_movements WHERE concept = 'Insumos';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION 'FALLO: no pudo borrar'; END IF;

  -- Salón B tiene la caja apagada.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  BEGIN
    INSERT INTO cash_movements (tenant_id, performed_by, type, amount, concept)
    VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000b1', 'expense', 10, 'x');
    RAISE EXCEPTION 'FALLO: caja apagada aceptó movimiento';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'CASH_DISABLED' THEN RAISE; END IF;
  END;

  -- Un owner no es superadmin: nada de funciones superadmin.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  BEGIN
    PERFORM superadmin_list_tenants();
    RAISE EXCEPTION 'FALLO: owner listó tenants';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'NOT_SUPERADMIN' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM superadmin_create_tenant('hack', 'Hack', 'UTC', 'X', 'x@x.com');
    RAISE EXCEPTION 'FALLO: owner creó tenant';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'NOT_SUPERADMIN' THEN RAISE; END IF;
  END;

  -- Superadmin.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000e1', true);
  SELECT count(*) INTO n FROM superadmin_list_tenants() l WHERE l.slug IN ('salon-a', 'salon-b');
  IF n <> 2 THEN RAISE EXCEPTION 'FALLO: debía listar los salones de prueba, listó %', n; END IF;
  SELECT count(*) INTO n FROM superadmin_list_tenants() l WHERE l.slug = 'plataforma';
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: listó el tenant interno'; END IF;
  v := superadmin_create_tenant('nuevo-salon', 'Nuevo Salón', 'America/Hermosillo', 'Dueña', 'Duena@Nuevo.com');
  BEGIN
    PERFORM superadmin_create_tenant('otro', 'Otro', 'No/Existe', 'X', 'x@x.com');
    RAISE EXCEPTION 'FALLO: aceptó zona horaria inválida';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_TIMEZONE' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM superadmin_create_tenant('admin', 'Reservado', 'UTC', 'X', 'x@x.com');
    RAISE EXCEPTION 'FALLO: aceptó slug reservado';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  PERFORM superadmin_update_tenant(v, 'Nuevo Salón 2', 'Reservas.Nuevo.com', 'active', 5, false);
  BEGIN
    PERFORM superadmin_update_tenant(v, 'N', NULL, 'active', 0, true);
    RAISE EXCEPTION 'FALLO: aceptó max_staff 0';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVALID_FEATURES' THEN RAISE; END IF;
  END;
  RESET ROLE;

  IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = v AND name = 'Nuevo Salón 2' AND custom_domain = 'reservas.nuevo.com'
                 AND subscription_status = 'active' AND (features ->> 'max_staff')::int = 5
                 AND (features ->> 'cash_control')::boolean = false) THEN
    RAISE EXCEPTION 'FALLO: el tenant no quedó como se esperaba';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM tenant_members WHERE tenant_id = v AND role = 'owner' AND email = 'duena@nuevo.com' AND user_id IS NULL) THEN
    RAISE EXCEPTION 'FALLO: falta la ficha del dueño';
  END IF;
  RAISE NOTICE 'Caja y superadmin OK';
END $$;
ROLLBACK;
