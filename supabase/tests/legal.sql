-- Prueba del Sprint 8 (aviso de privacidad, términos y consentimiento). Corre en una
-- transacción y se revierte. Falla (RAISE EXCEPTION) si alguna regla se rompe.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000f1', 'ana@a.com', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'luis@a.com', now()),
  ('00000000-0000-0000-0000-0000000000f3', 'beto@b.com', now());
INSERT INTO tenants (id, slug, name, timezone, subscription_status) VALUES
  ('cccccccc-0000-0000-0000-000000000001', 'salon-a', 'Salon A', 'America/Mexico_City', 'active'),
  ('cccccccc-0000-0000-0000-000000000002', 'salon-b', 'Salon B', 'America/Mexico_City', 'active'),
  ('cccccccc-0000-0000-0000-000000000003', 'salon-c', 'Salon C', 'America/Mexico_City', 'suspended');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('cccccccc-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', 'Ana', 'ana@a.com', 'owner'),
  ('cccccccc-0000-0000-0000-0000000000a2', 'cccccccc-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f2', 'Luis', 'luis@a.com', 'staff'),
  ('cccccccc-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f3', 'Beto', 'beto@b.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price, buffer_minutes) VALUES
  ('cccccccc-0000-0000-0000-0000000000c1', 'cccccccc-0000-0000-0000-000000000001', 'Corte', 30, 100, 0);
INSERT INTO staff_services (tenant_id, staff_id, service_id) VALUES
  ('cccccccc-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000c1');
INSERT INTO working_hours (tenant_id, staff_id, day_of_week, start_time, end_time)
SELECT 'cccccccc-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', d, '09:00', '18:00'
FROM generate_series(0, 6) d;

CREATE FUNCTION pg_temp.at_local(days INT, hhmm TEXT) RETURNS TIMESTAMPTZ LANGUAGE sql AS $$
  SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + days) + hhmm::time) AT TIME ZONE 'America/Mexico_City';
$$;
GRANT EXECUTE ON FUNCTION pg_temp.at_local(INT, TEXT) TO anon, authenticated;

DO $$
DECLARE
  ta CONSTANT UUID := 'cccccccc-0000-0000-0000-000000000001';
  tb CONSTANT UUID := 'cccccccc-0000-0000-0000-000000000002';
  tc CONSTANT UUID := 'cccccccc-0000-0000-0000-000000000003';
  svc CONSTANT UUID := 'cccccccc-0000-0000-0000-0000000000c1';
  ana CONSTANT UUID := 'cccccccc-0000-0000-0000-0000000000a1';
  v TEXT := public.current_legal_version();
  r RECORD; n INT; cust UUID; appt UUID; res TEXT;
BEGIN
  IF v IS NULL THEN RAISE EXCEPTION 'FALLO: no hay versión legal vigente'; END IF;

  -- 0. La firma anterior (sin consentimiento) ya no existe: no hay puerta lateral.
  IF to_regprocedure('public.book_appointment(uuid,uuid,uuid,timestamptz,text,text,text,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'FALLO: sigue existiendo book_appointment sin consentimiento';
  END IF;

  SET LOCAL ROLE anon;

  -- 1. Sin versión, con versión inexistente o vieja: CONSENT_REQUIRED.
  FOR res IN SELECT unnest(ARRAY[NULL, 'no-existe', '2020-01-v0']) LOOP
    BEGIN
      PERFORM * FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '10:00'), 'Cliente Uno', '5511111111', NULL, NULL, res, FALSE);
      RAISE EXCEPTION 'FALLO: reservó con versión legal %', coalesce(res, 'NULL');
    EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'CONSENT_REQUIRED' THEN RAISE; END IF; END;
  END LOOP;
  BEGIN
    PERFORM * FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '10:00'), 'Cliente Uno', '5511111111');
    RAISE EXCEPTION 'FALLO: reservó sin pasar versión legal';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'CONSENT_REQUIRED' THEN RAISE; END IF; END;
  RESET ROLE;
  SELECT count(*) INTO n FROM customers WHERE tenant_id = ta;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: un rechazo por consentimiento dejó un cliente (%)', n; END IF;

  -- 2. Reserva válida con correo y recordatorios: 3 consentimientos con la versión.
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '10:00'), 'Cliente Uno', '5511111111', 'uno@mail.com', NULL, v, TRUE);
  appt := r.appointment_id;
  RESET ROLE;
  SELECT customer_id INTO cust FROM appointments WHERE id = appt;
  SELECT count(*) INTO n FROM consents WHERE customer_id = cust AND appointment_id = appt AND document_version = v;
  IF n <> 3 THEN RAISE EXCEPTION 'FALLO: se esperaban 3 consentimientos, hubo %', n; END IF;
  IF NOT (SELECT accepted FROM consents WHERE appointment_id = appt AND purpose = 'privacy_notice')
     OR NOT (SELECT accepted FROM consents WHERE appointment_id = appt AND purpose = 'terms')
     OR NOT (SELECT accepted FROM consents WHERE appointment_id = appt AND purpose = 'reminders_email') THEN
    RAISE EXCEPTION 'FALLO: aceptaciones incorrectas con correo y recordatorios';
  END IF;

  -- Sin recordatorios: privacidad y términos sí, recordatorios no.
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '11:00'), 'Cliente Dos', '5522222222', 'dos@mail.com', NULL, v, FALSE);
  RESET ROLE;
  IF (SELECT accepted FROM consents WHERE appointment_id = r.appointment_id AND purpose = 'reminders_email') THEN
    RAISE EXCEPTION 'FALLO: marcó recordatorios sin pedirlos';
  END IF;

  -- Pidió recordatorios pero sin correo: no puede quedar como aceptado.
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '12:00'), 'Cliente Tres', '5533333333', NULL, NULL, v, TRUE);
  RESET ROLE;
  IF (SELECT accepted FROM consents WHERE appointment_id = r.appointment_id AND purpose = 'reminders_email') THEN
    RAISE EXCEPTION 'FALLO: recordatorios por correo aceptados sin correo';
  END IF;

  -- 3. Una reserva que falla (horario ocupado) no deja consentimientos nuevos.
  SELECT count(*) INTO n FROM consents;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM * FROM book_appointment(ta, svc, ana, pg_temp.at_local(3, '10:00'), 'Otro', '5544444444', NULL, NULL, v, TRUE);
    RAISE EXCEPTION 'FALLO: reservó un horario ocupado';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'SLOT_TAKEN' THEN RAISE; END IF; END;
  RESET ROLE;
  IF (SELECT count(*) FROM consents) <> n THEN RAISE EXCEPTION 'FALLO: una reserva fallida dejó consentimientos'; END IF;

  -- 4. Tablas cerradas para anon y authenticated.
  FOR res IN SELECT unnest(ARRAY['anon', 'authenticated']) LOOP
    EXECUTE format('SET LOCAL ROLE %I', res);
    BEGIN PERFORM 1 FROM consents LIMIT 1; RAISE EXCEPTION 'FALLO: % lee consents', res;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted) VALUES (ta, cust, 'terms', v, TRUE);
      RAISE EXCEPTION 'FALLO: % escribe consents', res;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM 1 FROM legal_versions LIMIT 1; RAISE EXCEPTION 'FALLO: % lee legal_versions', res;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
  END LOOP;

  -- 5. Un consentimiento no puede apuntar a un cliente de otro tenant (FK compuesta).
  BEGIN
    INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted) VALUES (tb, cust, 'terms', v, TRUE);
    RAISE EXCEPTION 'FALLO: consentimiento entre tenants';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;

  -- 6. Datos públicos del responsable: visibles para anon; suspendido no devuelve nada.
  UPDATE tenants SET legal_name = 'Ana Pérez', legal_address = 'Calle 1, CDMX', privacy_contact_email = 'privacidad@a.com' WHERE id = ta;
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM tenant_legal_info(ta);
  IF r.legal_name <> 'Ana Pérez' OR r.salon_name <> 'Salon A' THEN RAISE EXCEPTION 'FALLO: tenant_legal_info incorrecta'; END IF;
  SELECT count(*) INTO n FROM tenant_legal_info(tc);
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: tenant_legal_info expone un salón suspendido'; END IF;
  BEGIN PERFORM 1 FROM tenants LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee tenants';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- 7. Datos legales: el dueño edita los suyos; el personal y otros salones no.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f1', true);
  UPDATE tenants SET legal_name = 'Ana Pérez G.' WHERE id = ta;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: el dueño no pudo editar sus datos legales'; END IF;
  BEGIN UPDATE tenants SET legal_name = 'X' WHERE id = ta; RAISE EXCEPTION 'FALLO: nombre de 1 letra aceptado';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE tenants SET privacy_contact_email = 'no-es-correo' WHERE id = ta; RAISE EXCEPTION 'FALLO: correo inválido aceptado';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE tenants SET service_terms_accepted_at = now() WHERE id = ta; RAISE EXCEPTION 'FALLO: editó la aceptación de términos directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f2', true);
  UPDATE tenants SET legal_name = 'Hack' WHERE id = ta;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: el personal editó datos legales'; END IF;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f3', true);
  UPDATE tenants SET legal_name = 'Hack' WHERE id = ta;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: otro salón editó datos legales'; END IF;

  -- 8. Términos del servicio: solo el dueño, solo la versión vigente, con hora del servidor.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f2', true);
  BEGIN PERFORM accept_service_terms(v); RAISE EXCEPTION 'FALLO: el personal aceptó términos';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_AUTHORIZED' THEN RAISE; END IF; END;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f1', true);
  BEGIN PERFORM accept_service_terms('otra'); RAISE EXCEPTION 'FALLO: aceptó una versión inexistente';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'CONSENT_REQUIRED' THEN RAISE; END IF; END;
  PERFORM accept_service_terms(v);
  RESET ROLE;
  IF (SELECT service_terms_version FROM tenants WHERE id = ta) <> v
     OR (SELECT service_terms_accepted_at FROM tenants WHERE id = ta) IS NULL
     OR (SELECT service_terms_accepted_at FROM tenants WHERE id = tb) IS NOT NULL THEN
    RAISE EXCEPTION 'FALLO: aceptación de términos mal registrada';
  END IF;
  SET LOCAL ROLE anon;
  BEGIN PERFORM accept_service_terms(v); RAISE EXCEPTION 'FALLO: anon aceptó términos';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- 9. Anonimizar: personal y anon no; dueño de otro salón no encuentra al cliente; el dueño sí.
  INSERT INTO appointment_confirmation_tokens (tenant_id, appointment_id, token_hash, expires_at)
  VALUES (ta, appt, repeat('a', 64), now() + interval '1 day');
  UPDATE appointments SET notes = 'alergia al tinte' WHERE id = appt;
  UPDATE customers SET notes = 'embarazada' WHERE id = cust;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f2', true);
  BEGIN PERFORM anonymize_customer(cust); RAISE EXCEPTION 'FALLO: el personal anonimizó';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_AUTHORIZED' THEN RAISE; END IF; END;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f3', true);
  BEGIN PERFORM anonymize_customer(cust); RAISE EXCEPTION 'FALLO: otro salón anonimizó';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_AUTHORIZED' AND SQLERRM <> 'CUSTOMER_NOT_FOUND' THEN RAISE; END IF; END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN PERFORM anonymize_customer(cust); RAISE EXCEPTION 'FALLO: anon anonimizó';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  IF (SELECT full_name FROM customers WHERE id = cust) <> 'Cliente Uno' THEN RAISE EXCEPTION 'FALLO: se anonimizó sin permiso'; END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000f1', true);
  PERFORM anonymize_customer(cust);
  PERFORM anonymize_customer(cust); -- idempotente
  BEGIN PERFORM anonymize_customer(gen_random_uuid()); RAISE EXCEPTION 'FALLO: anonimizó un id inexistente';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'CUSTOMER_NOT_FOUND' THEN RAISE; END IF; END;
  RESET ROLE;

  SELECT * INTO r FROM customers WHERE id = cust;
  IF r.full_name <> 'Cliente eliminado' OR r.email IS NOT NULL OR r.notes IS NOT NULL OR r.phone = '5511111111' OR r.anonymized_at IS NULL THEN
    RAISE EXCEPTION 'FALLO: el cliente no quedó anonimizado (%)', r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM appointments WHERE id = appt) THEN RAISE EXCEPTION 'FALLO: se perdió la cita'; END IF;
  IF (SELECT notes FROM appointments WHERE id = appt) IS NOT NULL THEN RAISE EXCEPTION 'FALLO: quedaron notas en la cita'; END IF;
  IF EXISTS (SELECT 1 FROM appointment_confirmation_tokens WHERE appointment_id = appt) THEN RAISE EXCEPTION 'FALLO: sigue vivo el enlace de confirmación'; END IF;
  IF (SELECT count(*) FROM consents WHERE customer_id = cust) <> 3 THEN RAISE EXCEPTION 'FALLO: se perdió la prueba de consentimiento'; END IF;
  -- El mismo teléfono ya no reutiliza al cliente anonimizado: crea uno nuevo.
  SET LOCAL ROLE anon;
  SELECT * INTO r FROM book_appointment(ta, svc, ana, pg_temp.at_local(4, '10:00'), 'Cliente Uno Nuevo', '5511111111', NULL, NULL, v, FALSE);
  RESET ROLE;
  IF (SELECT customer_id FROM appointments WHERE id = r.appointment_id) = cust THEN RAISE EXCEPTION 'FALLO: reutilizó al cliente anonimizado'; END IF;

  RAISE NOTICE 'legal.sql: todo OK';
END $$;
ROLLBACK;
