-- Prueba del Sprint 7 (agenda en vivo). Verifica el REPLICA IDENTITY y que la política RLS
-- que usa Realtime aísla los salones. Si existe la publicación supabase_realtime, comprueba
-- también que appointments esté publicada. Se revierte al terminar.
BEGIN;
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1');
INSERT INTO tenants (id, slug, name) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-b', 'Salon B');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Owner A', 'a@x.com', 'owner'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Owner B', 'b@x.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corte A', 30, 100);
INSERT INTO customers (id, tenant_id, full_name, phone) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Cliente A', '1');
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price)
  VALUES ('aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1',
          'aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000d1', now() + interval '1 day', now() + interval '1 day 30 minutes', 100);

DO $$
DECLARE n int;
BEGIN
  IF (SELECT relreplident FROM pg_class WHERE oid = 'public.appointments'::regclass) <> 'f' THEN
    RAISE EXCEPTION 'FALLO: appointments debe tener REPLICA IDENTITY FULL';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'appointments') THEN
    RAISE EXCEPTION 'FALLO: appointments no está en la publicación supabase_realtime';
  END IF;

  -- Realtime entrega una fila solo si el suscriptor puede leerla (RLS).
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  SELECT count(*) INTO n FROM appointments; IF n <> 1 THEN RAISE EXCEPTION 'Salon A debería ver 1 cita, vio %', n; END IF;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  SELECT count(*) INTO n FROM appointments; IF n <> 0 THEN RAISE EXCEPTION 'FALLO: Salon B ve citas de Salon A (%)', n; END IF;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM appointments LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee appointments';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
END $$;

ROLLBACK;
SELECT 'realtime.sql OK' AS resultado;
