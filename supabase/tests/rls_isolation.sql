-- Prueba de aislamiento RLS. Ejecutar tras la migración, con el esquema auth de Supabase
-- (o un stub). Falla (RAISE EXCEPTION) si algún aislamiento se rompe.
BEGIN;
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000b2');
INSERT INTO tenants (id, slug, name) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-b', 'Salon B');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Owner A', 'a@x.com', 'owner'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Owner B', 'b@x.com', 'owner'),
  ('bbbbbbbb-0000-0000-0000-0000000000b2', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'Staff B', 'b2@x.com', 'staff');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corte A', 30, 100),
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Corte B', 30, 100);
INSERT INTO time_blocks (tenant_id, staff_id, start_at, end_at, reason) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000a1', now(), now() + interval '1 hour', 'privado');

DO $$
DECLARE n int;
BEGIN
  -- Cross-tenant FK: cita de tenant A con servicio de tenant B debe fallar.
  BEGIN
    INSERT INTO customers (id, tenant_id, full_name, phone) VALUES ('aaaaaaaa-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-000000000001', 'C', '1');
    INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price)
      VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000d1', now(), now() + interval '1 hour', 1);
    RAISE EXCEPTION 'FALLO: FK cross-tenant permitió la inserción';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- anon: ve servicios activos, no ve time_blocks, miembros ni clientes.
  SET LOCAL ROLE anon;
  SELECT count(*) INTO n FROM services; IF n <> 2 THEN RAISE EXCEPTION 'anon debería ver 2 servicios, vio %', n; END IF;
  BEGIN PERFORM 1 FROM time_blocks LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee time_blocks';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM tenant_members LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee tenant_members';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO customers (tenant_id, full_name, phone) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'x', '1'); RAISE EXCEPTION 'FALLO: anon inserta customers';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT count(*) INTO n FROM public_staff; IF n <> 3 THEN RAISE EXCEPTION 'public_staff debería listar 3, listó %', n; END IF;
  SELECT count(*) INTO n FROM resolve_tenant('salon-a'); IF n <> 1 THEN RAISE EXCEPTION 'resolve_tenant falló'; END IF;
  SELECT count(*) INTO n FROM public_busy_intervals('aaaaaaaa-0000-0000-0000-000000000001', NULL, now() - interval '1 day', now() + interval '1 day');
  IF n <> 1 THEN RAISE EXCEPTION 'busy_intervals debería devolver 1, devolvió %', n; END IF;
  RESET ROLE;

  -- Owner A: solo ve su tenant.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  SELECT count(*) INTO n FROM services; IF n <> 1 THEN RAISE EXCEPTION 'owner A debería ver 1 servicio, vio %', n; END IF;
  SELECT count(*) INTO n FROM tenants; IF n <> 1 THEN RAISE EXCEPTION 'owner A debería ver 1 tenant, vio %', n; END IF;
  SELECT count(*) INTO n FROM tenant_members; IF n <> 1 THEN RAISE EXCEPTION 'owner A debería ver 1 miembro, vio %', n; END IF;
  -- No puede escalar a superadmin ni cambiar su suscripción.
  BEGIN INSERT INTO tenant_members (tenant_id, full_name, email, role) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Evil', 'e@x.com', 'superadmin'); RAISE EXCEPTION 'FALLO: owner creó superadmin';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE tenants SET subscription_status = 'active'; RAISE EXCEPTION 'FALLO: owner cambió suscripción';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- No puede escribir en otro tenant.
  BEGIN INSERT INTO services (tenant_id, name, duration_minutes, price) VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'x', 10, 1); RAISE EXCEPTION 'FALLO: owner A escribió en tenant B';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- Staff B: no accede a caja.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b2', true);
  SELECT count(*) INTO n FROM cash_movements; IF n <> 0 THEN RAISE EXCEPTION 'staff no debería ver caja'; END IF;
  BEGIN INSERT INTO services (tenant_id, name, duration_minutes, price) VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'x', 10, 1); RAISE EXCEPTION 'FALLO: staff creó servicio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  RAISE NOTICE 'RLS OK';
END $$;
ROLLBACK;
