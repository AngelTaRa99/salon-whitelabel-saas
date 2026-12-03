-- Sprint 12: auditoría de seguridad de todo el esquema y prueba de carga/recuperación del envío.
-- Corre en una transacción y se revierte. El reloj se simula con p_now.
BEGIN;

-- 1. Auditoría estructural (cubre automáticamente cualquier tabla o función nueva) -----------------
DO $$
DECLARE r RECORD; n INT;
BEGIN
  -- 1a. Toda tabla de public tiene RLS activo.
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
           WHERE s.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity LOOP
    RAISE EXCEPTION 'FALLO: la tabla % no tiene RLS', r.relname;
  END LOOP;

  -- 1b. Tablas sensibles sin ningún privilegio para anon (solo se entra por funciones SECURITY DEFINER).
  FOR r IN SELECT t.table_name, t.privilege_type FROM information_schema.role_table_grants t
           WHERE t.table_schema = 'public' AND t.grantee = 'anon'
             AND t.table_name IN ('consents', 'legal_versions', 'reminder_jobs', 'appointment_manage_tokens',
                                  'appointment_confirmation_tokens', 'customers', 'appointments', 'tenant_members', 'cash_movements') LOOP
    RAISE EXCEPTION 'FALLO: anon tiene % sobre %', r.privilege_type, r.table_name;
  END LOOP;

  -- 1c. Ninguna función SECURITY DEFINER sin search_path fijo.
  FOR r IN SELECT p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
           WHERE s.nspname = 'public' AND p.prosecdef
             AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) cfg WHERE cfg LIKE 'search_path=%') LOOP
    RAISE EXCEPTION 'FALLO: función SECURITY DEFINER % sin search_path fijo', r.proname;
  END LOOP;

  -- 1d. Ninguna función de public es ejecutable por PUBLIC (todo se concede de forma explícita).
  FOR r IN SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
           WHERE s.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
             AND has_function_privilege('public', p.oid, 'EXECUTE') LOOP
    RAISE EXCEPTION 'FALLO: % (%) es ejecutable por PUBLIC', r.proname, r.args;
  END LOOP;

  -- 1e. Las funciones del envío solo las ejecuta service_role.
  FOR r IN SELECT p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
           WHERE s.nspname = 'public' AND p.proname IN ('claim_reminders', 'reminder_prepare', 'complete_reminder', 'reminder_optout', 'reminder_skip_reason')
             AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
                  OR NOT has_function_privilege('service_role', p.oid, 'EXECUTE')) LOOP
    RAISE EXCEPTION 'FALLO: permisos incorrectos en %', r.proname;
  END LOOP;

  -- 1f. Toda tabla con tenant_id tiene al menos una política (RLS sin políticas deja la tabla cerrada,
  -- pero conviene que sea una decisión explícita: se listan las que están cerradas a propósito).
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
           WHERE s.nspname = 'public' AND c.relkind = 'r'
             AND NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid)
             AND c.relname NOT IN ('consents', 'appointment_manage_tokens', 'appointment_confirmation_tokens') LOOP
    RAISE EXCEPTION 'FALLO: % tiene tenant_id pero ninguna política (¿debía estar cerrada a propósito?)', r.relname;
  END LOOP;
END $$;

-- 2. Carga: 500+ citas dentro de la ventana ----------------------------------------------------------
INSERT INTO tenants (id, slug, name, timezone, reminders_email_enabled, legal_name, legal_address, privacy_contact_email) VALUES
  ('ffffffff-0000-0000-0000-000000000001', 'carga', 'Carga', 'America/Mexico_City', TRUE, 'Carga SA', 'Calle 1', 'p@carga.com');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES
  ('ffffffff-0000-0000-0000-0000000000f1', 'ffffffff-0000-0000-0000-000000000001', 'Corte', 30, 100);
-- 14 especialistas x 40 horarios de 30 min (entre 3.5 h y 23.5 h antes) = 560 citas
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role)
SELECT ('ffffffff-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'ffffffff-0000-0000-0000-000000000001', NULL, 'Esp ' || g, 'e' || g || '@carga.com', 'staff'
FROM generate_series(1, 14) g;
INSERT INTO customers (id, tenant_id, full_name, phone, email)
SELECT ('ffffffff-0000-0000-0000-00000000' || lpad(g::text, 4, '0'))::uuid, 'ffffffff-0000-0000-0000-000000000001', 'Cliente ' || g, '55' || lpad(g::text, 8, '0'), 'c' || g || '@carga.com'
FROM generate_series(1, 560) g;
INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted, accepted_at)
SELECT 'ffffffff-0000-0000-0000-000000000001', c.id, 'reminders_email', current_legal_version(), TRUE, now() - interval '3 days'
FROM customers c WHERE c.tenant_id = 'ffffffff-0000-0000-0000-000000000001';

CREATE TEMP TABLE clock AS
  SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + 1) + time '12:00') AT TIME ZONE 'America/Mexico_City' AS t0;
GRANT SELECT ON clock TO service_role;
GRANT SELECT ON reminder_jobs TO service_role;

INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
SELECT 'ffffffff-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-0000000000f1',
       ('ffffffff-0000-0000-0000-0000000001' || lpad(((g - 1) / 40 + 1)::text, 2, '0'))::uuid,
       ('ffffffff-0000-0000-0000-00000000' || lpad(g::text, 4, '0'))::uuid,
       c.t0 + interval '3 hours 30 minutes' + ((g - 1) % 40) * interval '30 minutes',
       c.t0 + interval '4 hours' + ((g - 1) % 40) * interval '30 minutes', 100, 'pending'
FROM generate_series(1, 560) g, clock c;

DO $$
DECLARE
  t0 TIMESTAMPTZ := (SELECT c.t0 FROM clock c);
  total INT; dup INT; calls INT := 0; got INT; sent INT;
BEGIN
  SELECT count(*) INTO total FROM appointments WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
  IF total <> 560 THEN RAISE EXCEPTION 'preparación: % citas', total; END IF;

  SET LOCAL ROLE service_role;
  -- 2a. Una pasada con tope diario holgado: se reclama todo, por lotes de 20, sin repetir ningún trabajo.
  CREATE TEMP TABLE claimed (job_id UUID);
  GRANT ALL ON claimed TO service_role;
  LOOP
    INSERT INTO claimed SELECT r.job_id FROM claim_reminders(20, 100000, t0) r;
    GET DIAGNOSTICS got = ROW_COUNT;
    EXIT WHEN got = 0;
    calls := calls + 1;
    IF calls > 100 THEN RAISE EXCEPTION 'FALLO: el reclamo no termina'; END IF;
  END LOOP;
  SELECT count(*) - count(DISTINCT job_id) INTO dup FROM claimed;
  IF dup <> 0 THEN RAISE EXCEPTION 'FALLO: % trabajos reclamados más de una vez', dup; END IF;
  SELECT count(*) INTO got FROM claimed;
  IF got <> 560 THEN RAISE EXCEPTION 'FALLO: se reclamaron % de 560', got; END IF;
  IF calls <> 28 THEN RAISE EXCEPTION 'FALLO: se esperaban 28 lotes de 20, hubo %', calls; END IF;

  -- 2b. Se registran como enviados; una segunda pasada no vuelve a reclamar nada (idempotente).
  PERFORM complete_reminder(job_id, 'sent', 'm-' || job_id::text, NULL, t0) FROM claimed;
  SELECT count(*) INTO got FROM claim_reminders(20, 100000, t0 + interval '1 minute');
  IF got <> 0 THEN RAISE EXCEPTION 'FALLO: segunda pasada reclamó %', got; END IF;
  SELECT count(*) INTO sent FROM reminder_jobs WHERE status = 'sent' AND tenant_id = 'ffffffff-0000-0000-0000-000000000001';
  IF sent <> 560 THEN RAISE EXCEPTION 'FALLO: enviados % de 560', sent; END IF;
  RESET ROLE;
END $$;

-- 3. Corte del cron: se cae 20 h (de 12:00 a 08:00 del día siguiente) y regresa; no hay envíos tardíos ni masivos fuera de regla -----------
-- Se borran los trabajos y se simula que el cron no corrió hasta t0 + 20 h: las citas que ya pasaron o
-- están a menos de 3 h se omiten; las demás se envían una sola vez y con el tope diario respetado.
DELETE FROM reminder_jobs WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
-- Las citas se mueven 16 h adelante: unas quedan ya pasadas cuando el cron regresa, otras a menos de 3 h y otras dentro de la ventana.
-- (en dos pasos: la restricción anti-empalme se revisa fila por fila)
UPDATE appointments SET start_at = start_at + interval '100 days', end_at = end_at + interval '100 days' WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
UPDATE appointments SET start_at = start_at - interval '100 days' + interval '16 hours', end_at = end_at - interval '100 days' + interval '16 hours' WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
DO $$
DECLARE
  t0 TIMESTAMPTZ := (SELECT c.t0 FROM clock c);
  back TIMESTAMPTZ := (SELECT c.t0 + interval '20 hours' FROM clock c);
  got INT; late INT; expected INT; calls INT := 0;
BEGIN
  SELECT count(*) INTO expected FROM appointments a
    WHERE a.tenant_id = 'ffffffff-0000-0000-0000-000000000001' AND a.start_at > back + interval '3 hours' AND a.start_at <= back + interval '24 hours';
  SELECT count(*) INTO late FROM appointments WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001' AND start_at <= back + interval '3 hours';
  IF late = 0 THEN RAISE EXCEPTION 'preparación: la prueba debía tener citas ya pasadas u omitibles'; END IF;
  SET LOCAL ROLE service_role;
  -- A las 22:00 hora del salón no sale nada (horario de silencio), aunque haya citas elegibles.
  SELECT count(*) INTO got FROM claim_reminders(20, 100000, t0 + interval '10 hours');
  IF got <> 0 THEN RAISE EXCEPTION 'FALLO: se reclamaron % en horario de silencio', got; END IF;
  CREATE TEMP TABLE claimed2 (job_id UUID, appointment_id UUID, start_at TIMESTAMPTZ);
  GRANT ALL ON claimed2 TO service_role;
  LOOP
    INSERT INTO claimed2 SELECT r.job_id, r.appointment_id, r.start_at FROM claim_reminders(20, 100000, back) r;
    GET DIAGNOSTICS got = ROW_COUNT;
    EXIT WHEN got = 0;
    calls := calls + 1;
    IF calls > 100 THEN RAISE EXCEPTION 'FALLO: el reclamo no termina'; END IF;
  END LOOP;
  SELECT count(*) INTO late FROM claimed2 WHERE start_at <= back + interval '3 hours';
  IF late <> 0 THEN RAISE EXCEPTION 'FALLO: % recordatorios con la cita ya pasada o a menos de 3 h', late; END IF;
  SELECT count(*) INTO got FROM claimed2;
  IF got <> expected OR got = 0 THEN RAISE EXCEPTION 'FALLO: reclamados % y esperados %', got, expected; END IF;
  RESET ROLE;
END $$;

UPDATE appointments SET start_at = start_at + interval '100 days', end_at = end_at + interval '100 days' WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
UPDATE appointments SET start_at = start_at - interval '100 days' - interval '16 hours', end_at = end_at - interval '100 days' - interval '16 hours' WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';

-- 4. Tope diario: con el tope por defecto (100) nunca se reclaman más de 100 en 24 h -------------------
DELETE FROM reminder_jobs WHERE tenant_id = 'ffffffff-0000-0000-0000-000000000001';
DO $$
DECLARE
  t0 TIMESTAMPTZ := (SELECT c.t0 FROM clock c);
  got INT; total INT := 0; i INT;
BEGIN
  SET LOCAL ROLE service_role;
  FOR i IN 1..40 LOOP
    SELECT count(*) INTO got FROM claim_reminders(20, 100, t0);
    total := total + got;
  END LOOP;
  IF total <> 100 THEN RAISE EXCEPTION 'FALLO: el tope diario dejó pasar % (esperado 100)', total; END IF;
  RESET ROLE;
END $$;

ROLLBACK;
