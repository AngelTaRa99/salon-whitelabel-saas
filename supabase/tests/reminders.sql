-- Prueba del Sprint 10 (recordatorios por correo). Corre en una transacción y se revierte.
-- El reloj se simula con p_now: nunca hay que esperar 24 h reales.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'ana@a.com', now()),
  ('00000000-0000-0000-0000-0000000000c2', 'luis@a.com', now()),
  ('00000000-0000-0000-0000-0000000000c3', 'beto@b.com', now());
INSERT INTO tenants (id, slug, name, timezone, reminders_email_enabled, legal_name, legal_address, privacy_contact_email) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'salon-a', 'Salon A', 'America/Mexico_City', TRUE, 'Ana Pérez', 'Calle 1, CDMX', 'priv@a.com'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'salon-b', 'Salon B', 'America/Mexico_City', FALSE, 'Beto', 'Calle 2', 'priv@b.com'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'salon-c', 'Salon C', 'America/Mexico_City', TRUE, NULL, NULL, NULL);
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Ana', 'ana@a.com', 'owner'),
  ('eeeeeeee-0000-0000-0000-0000000000a2', 'eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'Luis', 'luis@a.com', 'staff'),
  ('eeeeeeee-0000-0000-0000-0000000000b1', 'eeeeeeee-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3', 'Beto', 'beto@b.com', 'owner'),
  ('eeeeeeee-0000-0000-0000-0000000000c1', 'eeeeeeee-0000-0000-0000-000000000003', NULL, 'Carla', 'carla@c.com', 'owner');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000f1', 'eeeeeeee-0000-0000-0000-000000000001', 'Corte', 30, 100),
  ('eeeeeeee-0000-0000-0000-0000000000f2', 'eeeeeeee-0000-0000-0000-000000000002', 'Corte B', 30, 100),
  ('eeeeeeee-0000-0000-0000-0000000000f3', 'eeeeeeee-0000-0000-0000-000000000003', 'Corte C', 30, 100);

-- Clientes del salón A: d1 con correo y consentimiento; d2 sin correo; d3 sin consentimiento;
-- d4 retiró el consentimiento después; d5 anonimizado; d6 con correo y consentimiento (otra cita).
INSERT INTO customers (id, tenant_id, full_name, phone, email, anonymized_at) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000d1', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente Uno', '5511111111', 'uno@mail.com', NULL),
  ('eeeeeeee-0000-0000-0000-0000000000d2', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente Dos', '5522222222', NULL, NULL),
  ('eeeeeeee-0000-0000-0000-0000000000d3', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente Tres', '5533333333', 'tres@mail.com', NULL),
  ('eeeeeeee-0000-0000-0000-0000000000d4', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente Cuatro', '5544444444', 'cuatro@mail.com', NULL),
  ('eeeeeeee-0000-0000-0000-0000000000d5', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente eliminado', 'ELIMINADO-x', NULL, now()),
  ('eeeeeeee-0000-0000-0000-0000000000d6', 'eeeeeeee-0000-0000-0000-000000000001', 'Cliente Seis', '5566666666', 'seis@mail.com', NULL),
  ('eeeeeeee-0000-0000-0000-0000000000db', 'eeeeeeee-0000-0000-0000-000000000002', 'Cliente B', '5577777777', 'b@mail.com', NULL),
  ('eeeeeeee-0000-0000-0000-0000000000dc', 'eeeeeeee-0000-0000-0000-000000000003', 'Cliente C', '5588888888', 'c@mail.com', NULL);
INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted, accepted_at)
SELECT 'eeeeeeee-0000-0000-0000-000000000001', ('eeeeeeee-0000-0000-0000-0000000000' || c)::uuid, 'reminders_email', current_legal_version(), a, now() - interval '5 days'
FROM (VALUES ('d1', TRUE), ('d2', TRUE), ('d4', TRUE), ('d5', TRUE), ('d6', TRUE)) AS v(c, a);
INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted, accepted_at) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000d3', 'reminders_email', current_legal_version(), FALSE, now() - interval '5 days'),
  ('eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000d4', 'reminders_email', current_legal_version(), FALSE, now() - interval '1 day'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-0000000000db', 'reminders_email', current_legal_version(), TRUE, now() - interval '5 days'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-0000000000dc', 'reminders_email', current_legal_version(), TRUE, now() - interval '5 days');

-- "Ahora" simulado: mañana a las 12:00 hora de CDMX, así los 24 h caen en horario de día.
CREATE TEMP TABLE clock AS
  SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + 1) + time '12:00') AT TIME ZONE 'America/Mexico_City' AS t0;
GRANT SELECT ON clock TO service_role, authenticated;
-- En Supabase service_role ya tiene permisos de tabla; el stub de pruebas no.
GRANT SELECT ON reminder_jobs TO service_role;

CREATE FUNCTION pg_temp.mk(id TEXT, cust TEXT, st appointment_status, start_off INTERVAL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
  SELECT ('eeeeeeee-0000-0000-0000-0000000000' || id)::uuid, 'eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000f1',
         'eeeeeeee-0000-0000-0000-0000000000a1', ('eeeeeeee-0000-0000-0000-0000000000' || cust)::uuid, t0 + start_off, t0 + start_off + interval '30 minutes', 100, st
  FROM clock;
$$;
-- Salón A. Las horas de inicio no se empalman entre sí.
SELECT pg_temp.mk('01', 'd1', 'pending',   interval '23 hours');            -- elegible
SELECT pg_temp.mk('02', 'd1', 'confirmed', interval '22 hours');            -- elegible (confirmada)
SELECT pg_temp.mk('03', 'd6', 'pending',   interval '30 hours');            -- aún no toca (30 h)
SELECT pg_temp.mk('04', 'd6', 'pending',   interval '2 hours');             -- falta poco (2 h)
SELECT pg_temp.mk('05', 'd2', 'pending',   interval '21 hours');            -- sin correo
SELECT pg_temp.mk('06', 'd3', 'pending',   interval '20 hours');            -- consentimiento false
SELECT pg_temp.mk('07', 'd4', 'pending',   interval '19 hours');            -- retiró el consentimiento
SELECT pg_temp.mk('08', 'd5', 'pending',   interval '18 hours');            -- anonimizado
SELECT pg_temp.mk('09', 'd6', 'cancelled', interval '17 hours');            -- cancelada
SELECT pg_temp.mk('0a', 'd6', 'completed', interval '16 hours');            -- terminada
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
SELECT 'eeeeeeee-0000-0000-0000-0000000000b2', 'eeeeeeee-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-0000000000f2', 'eeeeeeee-0000-0000-0000-0000000000b1',
       'eeeeeeee-0000-0000-0000-0000000000db', t0 + interval '20 hours', t0 + interval '21 hours', 100, 'pending' FROM clock;    -- salón con recordatorios apagados
INSERT INTO appointments (id, tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
SELECT 'eeeeeeee-0000-0000-0000-0000000000c2', 'eeeeeeee-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-0000000000f3', 'eeeeeeee-0000-0000-0000-0000000000c1',
       'eeeeeeee-0000-0000-0000-0000000000dc', t0 + interval '20 hours', t0 + interval '21 hours', 100, 'pending' FROM clock;    -- salón sin datos legales

CREATE FUNCTION pg_temp.aid(x TEXT) RETURNS UUID LANGUAGE sql IMMUTABLE AS $$ SELECT ('eeeeeeee-0000-0000-0000-0000000000' || x)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.aid(TEXT) TO service_role, authenticated;
CREATE FUNCTION pg_temp.status_of(x TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT status FROM reminder_jobs WHERE appointment_id = pg_temp.aid(x) AND kind = 'h24' $$;
CREATE FUNCTION pg_temp.why_of(x TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT last_error FROM reminder_jobs WHERE appointment_id = pg_temp.aid(x) AND kind = 'h24' $$;

DO $$
DECLARE
  t0 TIMESTAMPTZ := (SELECT c.t0 FROM clock c);
  ta CONSTANT UUID := 'eeeeeeee-0000-0000-0000-000000000001';
  tb CONSTANT UUID := 'eeeeeeee-0000-0000-0000-000000000002';
  r RECORD; n INT; st TEXT; job UUID; out TEXT;
BEGIN
  -- 0. Permisos: anon y authenticated no ejecutan nada; service_role sí.
  FOR st IN SELECT unnest(ARRAY['anon', 'authenticated']) LOOP
    EXECUTE format('SET LOCAL ROLE %I', st);
    BEGIN PERFORM claim_reminders(1, 1, now()); RAISE EXCEPTION 'FALLO: % ejecutó claim_reminders', st;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM reminder_optout(ta, gen_random_uuid(), TRUE); RAISE EXCEPTION 'FALLO: % ejecutó reminder_optout', st;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM complete_reminder(gen_random_uuid(), 'sent'); RAISE EXCEPTION 'FALLO: % ejecutó complete_reminder', st;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM reminder_prepare(gen_random_uuid(), repeat('a', 64)); RAISE EXCEPTION 'FALLO: % ejecutó reminder_prepare', st;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
  END LOOP;
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM reminder_jobs LIMIT 1; RAISE EXCEPTION 'FALLO: anon lee reminder_jobs';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- 1. Primera pasada (12:00 hora del salón): solo las citas 01 y 02 se entregan.
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0) c WHERE c.appointment_id IN (pg_temp.aid('01'), pg_temp.aid('02'));
  RESET ROLE;
  IF n <> 2 THEN RAISE EXCEPTION 'FALLO: debían entregarse las citas 01 y 02, fueron %', n; END IF;
  IF (SELECT count(*) FROM reminder_jobs WHERE status = 'sending') <> 2 THEN RAISE EXCEPTION 'FALLO: debía haber 2 trabajos en curso'; END IF;
  IF pg_temp.status_of('01') <> 'sending' OR (SELECT attempts FROM reminder_jobs WHERE appointment_id = pg_temp.aid('01')) <> 1 THEN
    RAISE EXCEPTION 'FALLO: la cita 01 debía estar enviando con 1 intento';
  END IF;
  -- Fuera de ventana (30 h, 2 h), salón apagado o sin datos legales: ni siquiera hay trabajo.
  IF EXISTS (SELECT 1 FROM reminder_jobs WHERE appointment_id IN (pg_temp.aid('03'), pg_temp.aid('04'), pg_temp.aid('b2'), pg_temp.aid('09'), pg_temp.aid('0a'))) THEN
    RAISE EXCEPTION 'FALLO: se creó trabajo para una cita que no entra (30 h, 2 h, salón apagado, cancelada o terminada)';
  END IF;
  -- No cumplen las reglas: descartadas con su motivo (c2: salón con recordatorios encendidos pero sin datos legales).
  IF pg_temp.status_of('c2') IS DISTINCT FROM 'skipped' OR pg_temp.why_of('c2') <> 'faltan datos legales del salon' THEN
    RAISE EXCEPTION 'FALLO: salón sin datos legales debía quedar skipped (%)', pg_temp.why_of('c2');
  END IF;
  FOR r IN SELECT * FROM (VALUES ('05', 'cliente sin correo'), ('06', 'sin consentimiento'), ('07', 'sin consentimiento'), ('08', 'cliente anonimizado')) AS v(id, why) LOOP
    IF pg_temp.status_of(r.id) IS DISTINCT FROM 'skipped' OR pg_temp.why_of(r.id) IS DISTINCT FROM r.why THEN
      RAISE EXCEPTION 'FALLO: cita % debía quedar skipped (%), fue % (%)', r.id, r.why, pg_temp.status_of(r.id), pg_temp.why_of(r.id);
    END IF;
  END LOOP;

  -- 2. Datos que recibe la ruta: lo necesario para el correo, nada más.
  SET LOCAL ROLE service_role;
  SELECT * INTO r FROM claim_reminders(20, 100, t0 + interval '1 second') LIMIT 1;  -- nada nuevo: ya están en curso
  RESET ROLE;
  IF r.job_id IS NOT NULL THEN RAISE EXCEPTION 'FALLO: reclamó dos veces el mismo trabajo'; END IF;

  -- 3. Reintentos: en curso por más de 15 min vuelve a la cola y se reclama otra vez (intento 2).
  SET LOCAL ROLE service_role;
  SELECT * INTO r FROM claim_reminders(20, 100, t0 + interval '16 minutes') LIMIT 1;
  RESET ROLE;
  IF r.job_id IS NULL OR r.attempts <> 2 THEN RAISE EXCEPTION 'FALLO: el trabajo atorado debía reclamarse con intento 2 (%)', r; END IF;
  IF r.customer_email NOT IN ('uno@mail.com') OR r.salon_slug <> 'salon-a' OR r.service_name <> 'Corte' OR r.staff_name <> 'Ana' OR r.cancellation_min_hours <> 12 THEN
    RAISE EXCEPTION 'FALLO: datos del correo incorrectos (%)', r;
  END IF;

  -- 4. Resultados: enviado; reintento con espera creciente; tercer fallo = failed.
  job := r.job_id;
  SET LOCAL ROLE service_role;
  IF complete_reminder(job, 'sent', 'msg_123', NULL, t0 + interval '17 minutes') <> 'sent' THEN RAISE EXCEPTION 'FALLO: no marcó enviado'; END IF;
  RESET ROLE;
  IF (SELECT sent_at FROM reminder_jobs WHERE id = job) IS NULL OR (SELECT provider_message_id FROM reminder_jobs WHERE id = job) <> 'msg_123' THEN
    RAISE EXCEPTION 'FALLO: envío mal registrado';
  END IF;
  SET LOCAL ROLE service_role;
  BEGIN PERFORM complete_reminder(job, 'sent'); RAISE EXCEPTION 'FALLO: completó dos veces';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'JOB_NOT_FOUND' THEN RAISE; END IF; END;
  BEGIN PERFORM complete_reminder(job, 'otra-cosa'); RAISE EXCEPTION 'FALLO: aceptó un resultado inválido';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'INVALID_OUTCOME' THEN RAISE; END IF; END;
  -- La otra cita (en curso, intento 2): retry -> a la cola con espera de 5 min; luego intento 3 -> retry -> failed.
  SELECT j.id INTO job FROM reminder_jobs j WHERE j.status = 'sending' LIMIT 1;
  IF complete_reminder(job, 'retry', NULL, 'HTTP 503', t0 + interval '20 minutes') <> 'queued' THEN RAISE EXCEPTION 'FALLO: debía reintentar'; END IF;
  RESET ROLE;
  IF (SELECT send_at FROM reminder_jobs WHERE id = job) <> t0 + interval '25 minutes' THEN RAISE EXCEPTION 'FALLO: espera de reintento incorrecta'; END IF;
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '21 minutes');   -- aún no toca
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: reclamó un reintento antes de su hora'; END IF;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '26 minutes');   -- toca: intento 3
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: el reintento debía reclamarse (%)', n; END IF;
  IF complete_reminder(job, 'retry', NULL, 'HTTP 503', t0 + interval '27 minutes') <> 'failed' THEN RAISE EXCEPTION 'FALLO: al tercer intento debía quedar failed'; END IF;
  RESET ROLE;
  IF (SELECT last_error FROM reminder_jobs WHERE id = job) <> 'HTTP 503' THEN RAISE EXCEPTION 'FALLO: no guardó el error'; END IF;

  -- 5. Horario de silencio (08:00 a 20:59 hora del salón). La cita 10 es a las 21:00 del día siguiente
  -- y la 11 a las 07:00 del subsiguiente: sus recordatorios "caen" de noche y esperan a las 08:00.
  PERFORM pg_temp.mk('10', 'd1', 'pending', interval '33 hours');
  PERFORM pg_temp.mk('11', 'd1', 'pending', interval '43 hours');
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '10 hours');              -- 22:00 local
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: entregó en horario de silencio (22:00)'; END IF;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '19 hours');              -- 07:00 local
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: entregó de madrugada (07:00)'; END IF;
  RESET ROLE;
  IF pg_temp.status_of('10') <> 'queued' OR pg_temp.status_of('11') <> 'queued' THEN RAISE EXCEPTION 'FALLO: en silencio debían esperar en cola'; END IF;
  SET LOCAL ROLE service_role;
  -- A las 08:30 también toca la cita 03 (a 9.5 h, ya dentro de la ventana): se cuenta solo lo que se está probando.
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '20 hours' + interval '30 minutes') c
  WHERE c.appointment_id IN (pg_temp.aid('10'), pg_temp.aid('11'));
  RESET ROLE;
  IF n <> 2 OR pg_temp.status_of('10') <> 'sending' OR pg_temp.status_of('11') <> 'sending' THEN
    RAISE EXCEPTION 'FALLO: a las 08:30 debían entregarse las dos citas (%)', n;
  END IF;

  -- 6. Tope diario: con tope 1 se entrega una cita y la siguiente pasada ya no (el cupo lo ocupa la que está en curso);
  -- con tope 100 se entrega la otra. (Citas 20 y 21: 12:00 y 13:00 del día t0+3.)
  PERFORM pg_temp.mk('20', 'd6', 'pending', interval '72 hours');
  PERFORM pg_temp.mk('21', 'd6', 'pending', interval '73 hours');
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM claim_reminders(20, 1, t0 + interval '49 hours');
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: con tope 1 debía entregar 1 (%)', n; END IF;
  SELECT count(*) INTO n FROM claim_reminders(20, 1, t0 + interval '49 hours');
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: el tope diario no frenó (%)', n; END IF;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '49 hours');
  RESET ROLE;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: con tope 100 debía entregar la otra (%)', n; END IF;

  RAISE NOTICE 'reminders.sql parte 1 OK';
END $$;

DO $$
DECLARE
  t0 TIMESTAMPTZ := (SELECT c.t0 FROM clock c);
  ta CONSTANT UUID := 'eeeeeeee-0000-0000-0000-000000000001';
  tb CONSTANT UUID := 'eeeeeeee-0000-0000-0000-000000000002';
  d6 CONSTANT UUID := 'eeeeeeee-0000-0000-0000-0000000000d6';   -- dueña de las citas 20 y 21
  r RECORD; n INT; job UUID; out TEXT; latest BOOLEAN; appt UUID; sa UUID;
BEGIN
  -- 7. reminder_prepare: emite el enlace de gestión (vence al empezar la cita) solo para trabajos en curso.
  SELECT j.id, j.appointment_id INTO job, appt FROM reminder_jobs j WHERE j.appointment_id IN (pg_temp.aid('20'), pg_temp.aid('21')) AND j.status = 'sending' LIMIT 1;
  IF job IS NULL THEN RAISE EXCEPTION 'FALLO: no hay un trabajo en curso para probar'; END IF;
  SET LOCAL ROLE service_role;
  PERFORM reminder_prepare(job, encode(sha256(convert_to('tok-prep', 'UTF8')), 'hex'));
  BEGIN PERFORM reminder_prepare(gen_random_uuid(), repeat('a', 64)); RAISE EXCEPTION 'FALLO: preparó un trabajo inexistente';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'JOB_NOT_FOUND' THEN RAISE; END IF; END;
  RESET ROLE;
  IF (SELECT expires_at FROM appointment_manage_tokens WHERE token_hash = encode(sha256(convert_to('tok-prep', 'UTF8')), 'hex'))
     <> (SELECT start_at FROM appointments WHERE id = appt) THEN
    RAISE EXCEPTION 'FALLO: el enlace del correo debe vencer al empezar la cita';
  END IF;
  SET LOCAL ROLE anon;   -- el enlace funciona con la puerta pública del Sprint 9
  SELECT * INTO r FROM manage_view_by_token(ta, encode(sha256(convert_to('tok-prep', 'UTF8')), 'hex'));
  RESET ROLE;
  IF r.outcome <> 'ok' THEN RAISE EXCEPTION 'FALLO: el enlace emitido no abre la cita (%)', r.outcome; END IF;

  -- 8. Un cambio de hora invalida el recordatorio ya enviado: queda como historial y se crea otro.
  SELECT j.appointment_id INTO sa FROM reminder_jobs j WHERE j.status = 'sent' AND j.kind = 'h24' AND j.appointment_id IN (pg_temp.aid('01'), pg_temp.aid('02')) LIMIT 1;
  IF (SELECT j.status FROM reminder_jobs j WHERE j.appointment_id = sa AND j.kind = 'h24') <> 'sent' THEN RAISE EXCEPTION 'FALLO: una de las citas 01/02 debía tener su recordatorio enviado'; END IF;
  UPDATE appointments SET start_at = start_at + interval '90 minutes', end_at = end_at + interval '90 minutes' WHERE id = sa;
  IF (SELECT j.status FROM reminder_jobs j WHERE j.appointment_id = sa AND j.kind = 'h24') IS NOT NULL OR NOT EXISTS (SELECT 1 FROM reminder_jobs WHERE appointment_id = sa AND kind = 'h24_superseded' AND status = 'sent') THEN
    RAISE EXCEPTION 'FALLO: el recordatorio enviado debía pasar a historial al mover la cita';
  END IF;
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM claim_reminders(20, 100, t0 + interval '1 hour') c WHERE c.appointment_id = sa;
  RESET ROLE;
  IF n <> 1 OR (SELECT j.status FROM reminder_jobs j WHERE j.appointment_id = sa AND j.kind = 'h24') <> 'sending' THEN RAISE EXCEPTION 'FALLO: la cita movida debía recibir un recordatorio nuevo (%)', n; END IF;
  -- Y uno en cola o descartado se borra al mover la cita.
  UPDATE appointments SET start_at = start_at + interval '10 hours', end_at = end_at + interval '10 hours' WHERE id = pg_temp.aid('05');
  IF pg_temp.status_of('05') IS NOT NULL THEN RAISE EXCEPTION 'FALLO: un trabajo descartado debía borrarse al mover la cita'; END IF;

  -- 9. Baja: GET no cambia nada; confirmar guarda la retirada del consentimiento; las citas siguientes se descartan.
  SET LOCAL ROLE service_role;
  SELECT reminder_optout(ta, job, FALSE) INTO out;
  RESET ROLE;
  IF out <> 'pending' OR (SELECT accepted FROM consents WHERE customer_id = d6 AND purpose = 'reminders_email' ORDER BY accepted_at DESC, id DESC LIMIT 1) IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLO: ver la baja no debe cambiar nada (%)', out;
  END IF;
  SET LOCAL ROLE service_role;
  SELECT reminder_optout(tb, job, TRUE) INTO out;   -- trabajo de otro salón
  IF out <> 'invalid' THEN RAISE EXCEPTION 'FALLO: baja con trabajo de otro salón debía ser invalid (%)', out; END IF;
  SELECT reminder_optout(ta, gen_random_uuid(), TRUE) INTO out;
  IF out <> 'invalid' THEN RAISE EXCEPTION 'FALLO: baja con trabajo inexistente debía ser invalid (%)', out; END IF;
  SELECT reminder_optout(ta, job, TRUE) INTO out;
  IF out <> 'unsubscribed' THEN RAISE EXCEPTION 'FALLO: debía darse de baja (%)', out; END IF;
  SELECT reminder_optout(ta, job, TRUE) INTO out;
  IF out <> 'already' THEN RAISE EXCEPTION 'FALLO: la baja debe ser idempotente (%)', out; END IF;
  RESET ROLE;
  SELECT accepted INTO latest FROM consents WHERE customer_id = d6 AND purpose = 'reminders_email' ORDER BY accepted_at DESC, id DESC LIMIT 1;
  IF latest IS NOT FALSE THEN RAISE EXCEPTION 'FALLO: la baja debía dejar el último consentimiento en false'; END IF;
  PERFORM pg_temp.mk('30', 'd6', 'pending', interval '80 hours');
  SET LOCAL ROLE service_role;
  PERFORM claim_reminders(20, 100, t0 + interval '56 hours');   -- 20:00 local, la cita 30 queda a 24 h
  RESET ROLE;
  IF pg_temp.status_of('30') <> 'skipped' OR pg_temp.why_of('30') <> 'sin consentimiento' THEN
    RAISE EXCEPTION 'FALLO: tras la baja la cita nueva debía descartarse (% / %)', pg_temp.status_of('30'), pg_temp.why_of('30');
  END IF;

  -- 10. El dueño enciende y apaga; sin datos legales no se puede encender; personal y anon no.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000c1', true);
  PERFORM set_reminders_email(FALSE);
  PERFORM set_reminders_email(TRUE);
  BEGIN UPDATE tenants SET reminders_email_enabled = TRUE WHERE id = ta; RAISE EXCEPTION 'FALLO: editó el flag directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  IF NOT (SELECT reminders_email_enabled FROM tenants WHERE id = ta) THEN RAISE EXCEPTION 'FALLO: no encendió'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000c2', true);
  BEGIN PERFORM set_reminders_email(FALSE); RAISE EXCEPTION 'FALLO: el personal cambió el flag';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'NOT_AUTHORIZED' THEN RAISE; END IF; END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN PERFORM set_reminders_email(TRUE); RAISE EXCEPTION 'FALLO: anon cambió el flag';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  UPDATE tenants SET reminders_email_enabled = FALSE, legal_address = NULL WHERE id = ta;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000c1', true);
  BEGIN PERFORM set_reminders_email(TRUE); RAISE EXCEPTION 'FALLO: encendió sin datos legales';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'LEGAL_INCOMPLETE' THEN RAISE; END IF; END;
  RESET ROLE;

  -- 11. Panel: el dueño ve los recordatorios de su salón y no los de otro; sin la columna del proveedor.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000c1', true);
  SELECT count(*) INTO n FROM reminder_jobs;
  IF n = 0 OR EXISTS (SELECT 1 FROM reminder_jobs WHERE tenant_id <> ta) THEN RAISE EXCEPTION 'FALLO: el dueño debe ver solo los trabajos de su salón (%)', n; END IF;
  BEGIN PERFORM provider_message_id FROM reminder_jobs LIMIT 1; RAISE EXCEPTION 'FALLO: el panel lee provider_message_id';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000c3', true);
  SELECT count(*) INTO n FROM reminder_jobs;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: otro salón ve trabajos ajenos (%)', n; END IF;
  RESET ROLE;

  -- 12. Borrar la cita borra su trabajo (FK compuesta con cascada).
  DELETE FROM appointments WHERE id = pg_temp.aid('06');
  IF EXISTS (SELECT 1 FROM reminder_jobs WHERE appointment_id = pg_temp.aid('06')) THEN RAISE EXCEPTION 'FALLO: quedó un trabajo huérfano'; END IF;

  RAISE NOTICE 'reminders.sql parte 2 OK';
END $$;
ROLLBACK;

