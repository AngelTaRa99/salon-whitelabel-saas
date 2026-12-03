-- Prueba de la reserva pública (Sprint 2). Ejecutar tras las migraciones, con el
-- esquema auth de Supabase (o un stub). Falla (RAISE EXCEPTION) si alguna
-- validación se rompe. Todo corre en una transacción y se revierte.
BEGIN;
INSERT INTO tenants (id, slug, name, timezone, whatsapp_phone) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A', 'America/Mexico_City', '5215512345678'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-b', 'Salon B', 'UTC', NULL);
INSERT INTO tenant_members (id, tenant_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Ana', 'a@x.com', 'owner'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Luis', 'l@x.com', 'staff'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Beto', 'b@x.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price, buffer_minutes) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corte', 45, 250, 15),
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Corte B', 30, 100, 0);
-- Ana presta el servicio; Luis no.
INSERT INTO staff_services (tenant_id, staff_id, service_id) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000c1'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000000c1');
-- Ana y Luis trabajan todos los días de 09:00 a 18:00 (hora de CDMX).
INSERT INTO working_hours (tenant_id, staff_id, day_of_week, start_time, end_time)
SELECT 'aaaaaaaa-0000-0000-0000-000000000001', s, d, '09:00', '18:00'
FROM generate_series(0, 6) d,
     unnest(ARRAY['aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000a2']::uuid[]) s;

-- Llama a book_appointment y devuelve 'OK' o el código de error.
CREATE FUNCTION pg_temp.try_book(
  p_tenant UUID, p_service UUID, p_staff UUID, p_start TIMESTAMPTZ,
  p_phone TEXT DEFAULT '55 1234 5678', p_name TEXT DEFAULT 'Cliente'
) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
  PERFORM * FROM public.book_appointment(p_tenant, p_service, p_staff, p_start, p_name, p_phone, p_legal_version => public.current_legal_version());
  RETURN 'OK';
EXCEPTION WHEN raise_exception THEN
  RETURN SQLERRM;
END $$;

-- Hora local de CDMX dentro de 3 días -> timestamptz.
CREATE FUNCTION pg_temp.at_local(hhmm TEXT) RETURNS TIMESTAMPTZ LANGUAGE sql AS $$
  SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + 3) + hhmm::time)
         AT TIME ZONE 'America/Mexico_City';
$$;

GRANT EXECUTE ON FUNCTION pg_temp.try_book(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION pg_temp.at_local(TEXT) TO anon;

DO $$
DECLARE
  t_a CONSTANT UUID := 'aaaaaaaa-0000-0000-0000-000000000001';
  t_b CONSTANT UUID := 'bbbbbbbb-0000-0000-0000-000000000001';
  svc CONSTANT UUID := 'aaaaaaaa-0000-0000-0000-0000000000c1';
  svc_b CONSTANT UUID := 'bbbbbbbb-0000-0000-0000-0000000000c1';
  ana CONSTANT UUID := 'aaaaaaaa-0000-0000-0000-0000000000a1';
  luis CONSTANT UUID := 'aaaaaaaa-0000-0000-0000-0000000000a2';
  beto CONSTANT UUID := 'bbbbbbbb-0000-0000-0000-0000000000b1';
  res TEXT;
  n INT;
  r RECORD;

BEGIN
  SET LOCAL ROLE anon;

  -- anon sigue sin poder insertar citas directamente.
  BEGIN
    INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price)
    VALUES (t_a, svc, ana, gen_random_uuid(), now(), now() + interval '1 hour', 0);
    RAISE EXCEPTION 'FALLO: anon inserta appointments';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Reserva válida: precio y fin salen del servicio (45 + 15 buffer).
  SELECT * INTO r FROM book_appointment(t_a, svc, ana, pg_temp.at_local('10:00'), 'Cliente Uno', '55-1234-5678', 'C1@Mail.com', p_legal_version => current_legal_version());
  IF r.total_price <> 250 THEN RAISE EXCEPTION 'precio esperado 250, fue %', r.total_price; END IF;
  IF r.end_at - r.start_at <> interval '60 minutes' THEN RAISE EXCEPTION 'duración esperada 60 min, fue %', r.end_at - r.start_at; END IF;
  IF r.staff_name <> 'Ana' OR r.service_name <> 'Corte' THEN RAISE EXCEPTION 'resumen incorrecto'; END IF;

  -- Empalme (incluye el buffer): 10:45 cae dentro de 10:00-11:00.
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('10:45'), '5599999999');
  IF res <> 'SLOT_TAKEN' THEN RAISE EXCEPTION 'empalme: esperado SLOT_TAKEN, fue %', res; END IF;
  -- Justo al terminar sí se puede.
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('11:00'), '5599999999');
  IF res <> 'OK' THEN RAISE EXCEPTION 'contiguo: esperado OK, fue %', res; END IF;

  -- Fuera de horario laboral: empieza antes o termina después.
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('08:30'), '5588888888');
  IF res <> 'OUTSIDE_WORKING_HOURS' THEN RAISE EXCEPTION 'antes de horario: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('17:30'), '5588888888');
  IF res <> 'OUTSIDE_WORKING_HOURS' THEN RAISE EXCEPTION 'después de horario: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('17:00'), '5588888888');
  IF res <> 'OK' THEN RAISE EXCEPTION 'último slot 17:00-18:00: fue %', res; END IF;

  -- Staff que no presta el servicio, o de otro tenant.
  res := pg_temp.try_book(t_a, svc, luis, pg_temp.at_local('12:00'));
  IF res <> 'STAFF_UNAVAILABLE' THEN RAISE EXCEPTION 'staff sin servicio: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, beto, pg_temp.at_local('12:00'));
  IF res <> 'STAFF_UNAVAILABLE' THEN RAISE EXCEPTION 'staff de otro tenant: fue %', res; END IF;
  -- Servicio de otro tenant.
  res := pg_temp.try_book(t_a, svc_b, ana, pg_temp.at_local('12:00'));
  IF res <> 'SERVICE_UNAVAILABLE' THEN RAISE EXCEPTION 'servicio de otro tenant: fue %', res; END IF;

  -- Ventana: pasado y > 60 días.
  res := pg_temp.try_book(t_a, svc, ana, now() - interval '1 hour');
  IF res <> 'OUT_OF_WINDOW' THEN RAISE EXCEPTION 'pasado: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('10:00') + interval '70 days');
  IF res <> 'OUT_OF_WINDOW' THEN RAISE EXCEPTION 'lejano: fue %', res; END IF;

  -- Datos de cliente inválidos.
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('13:00'), '123');
  IF res <> 'INVALID_CUSTOMER' THEN RAISE EXCEPTION 'teléfono corto: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('13:00'), '5512345678', ' ');
  IF res <> 'INVALID_CUSTOMER' THEN RAISE EXCEPTION 'nombre vacío: fue %', res; END IF;

  -- Límite por teléfono: Cliente Uno ya tiene 1; con 2 más llega a 3 y la 4a falla.
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('13:00'), '5512345678');
  IF res <> 'OK' THEN RAISE EXCEPTION 'reserva 2 por teléfono: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('14:00'), '5512345678');
  IF res <> 'OK' THEN RAISE EXCEPTION 'reserva 3 por teléfono: fue %', res; END IF;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('15:00'), '5512345678');
  IF res <> 'TOO_MANY_BOOKINGS' THEN RAISE EXCEPTION 'límite por teléfono: fue %', res; END IF;

  RESET ROLE;

  -- El cliente se reutiliza por teléfono (normalizado a dígitos), sin duplicarse.
  SELECT count(*) INTO n FROM customers WHERE tenant_id = t_a AND phone = '5512345678';
  IF n <> 1 THEN RAISE EXCEPTION 'cliente duplicado: %', n; END IF;
  SELECT count(*) INTO n FROM appointments WHERE tenant_id = t_a AND source = 'public';
  IF n <> 5 THEN RAISE EXCEPTION 'esperadas 5 citas públicas, hubo %', n; END IF;

  -- Bloqueo de agenda: impide reservar encima.
  INSERT INTO time_blocks (tenant_id, staff_id, start_at, end_at, reason)
  VALUES (t_a, ana, pg_temp.at_local('15:30'), pg_temp.at_local('16:00'), 'comida');
  SET LOCAL ROLE anon;
  res := pg_temp.try_book(t_a, svc, ana, pg_temp.at_local('15:00'), '5577777777');
  IF res <> 'SLOT_TAKEN' THEN RAISE EXCEPTION 'bloqueo: esperado SLOT_TAKEN, fue %', res; END IF;
  -- public_busy_intervals ve las citas y el bloqueo, sin datos privados.
  SELECT count(*) INTO n FROM public_busy_intervals(t_a, ana, pg_temp.at_local('00:00'), pg_temp.at_local('23:59'));
  IF n <> 6 THEN RAISE EXCEPTION 'busy_intervals: esperados 6, fue %', n; END IF;
  -- resolve_tenant expone el WhatsApp del salón.
  SELECT count(*) INTO n FROM resolve_tenant('salon-a') WHERE whatsapp_phone = '5215512345678';
  IF n <> 1 THEN RAISE EXCEPTION 'resolve_tenant sin whatsapp_phone'; END IF;
  RESET ROLE;

  -- Tenant suspendido: no acepta reservas.
  UPDATE tenants SET subscription_status = 'suspended' WHERE id = t_b;
  SET LOCAL ROLE anon;
  res := pg_temp.try_book(t_b, svc_b, beto, now() + interval '1 day');
  IF res <> 'TENANT_UNAVAILABLE' THEN RAISE EXCEPTION 'suspendido: fue %', res; END IF;
  RESET ROLE;

  RAISE NOTICE 'Reserva pública OK';
END $$;
ROLLBACK;
