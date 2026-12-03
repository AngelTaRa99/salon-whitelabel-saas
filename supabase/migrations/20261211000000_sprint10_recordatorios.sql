-- =============================================================================
-- Sprint 10: recordatorios de la cita por correo (24 h antes)
--
-- Cómo funciona: un cron (pg_cron de Supabase, ver docs/recordatorios.md) llama cada 10 min
-- a la ruta POST /api/cron/reminders de la app. La ruta usa la llave service_role y estas
-- funciones:
--   claim_reminders()   crea el trabajo de las citas que ya están a 24 h o menos, descarta las
--                       que dejaron de cumplir las reglas y entrega las que toca enviar ahora.
--   reminder_prepare()  emite el enlace de gestión (Sprint 9) que va dentro del correo.
--   complete_reminder() registra el resultado (enviado, reintentar, falló).
--   reminder_optout()   baja del cliente desde el enlace del correo.
-- Reglas (todas se revalidan al enviar): cita pendiente o confirmada; faltan más de 3 h;
-- salón activo con recordatorios encendidos y sus datos legales completos; cliente con correo,
-- sin anonimizar y con su ÚLTIMO consentimiento de recordatorios en "aceptado"; solo entre
-- 08:00 y 21:00 hora del salón (fuera de ese horario el trabajo espera); tope diario global
-- (Resend Free permite 100 al día). Un solo recordatorio por cita y canal (índice único).
--
-- Todas las funciones son SOLO para service_role: ni anon ni authenticated pueden llamarlas.
-- La baja y el consentimiento se guardan en `consents` (la última fila manda), sin tabla extra.
--
-- Ver docs/sql-review.md (sección Sprint 10). Prueba: supabase/tests/reminders.sql.
-- =============================================================================

ALTER TABLE tenants ADD COLUMN reminders_email_enabled BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE reminder_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  appointment_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  kind TEXT NOT NULL DEFAULT 'h24' CHECK (kind IN ('h24', 'h24_superseded')),
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'whatsapp')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  send_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT CHECK (char_length(last_error) <= 200),  -- sin datos personales
  provider_message_id TEXT,
  sent_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reminder_jobs_appointment_fk FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments (id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT reminder_jobs_customer_fk FOREIGN KEY (customer_id, tenant_id)
    REFERENCES customers (id, tenant_id) ON DELETE CASCADE
);
-- Un solo recordatorio vigente por cita y canal. Los reemplazados ('h24_superseded') se conservan como historial.
CREATE UNIQUE INDEX reminder_jobs_one_per_appointment ON reminder_jobs (appointment_id, kind, channel) WHERE kind = 'h24';
CREATE INDEX reminder_jobs_due_idx ON reminder_jobs (send_at) WHERE status = 'queued';
CREATE INDEX reminder_jobs_sent_idx ON reminder_jobs (sent_at) WHERE status = 'sent';

ALTER TABLE reminder_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON reminder_jobs FROM PUBLIC, anon, authenticated;
-- El panel lee el estado de los recordatorios de su salón, sin el id del proveedor.
GRANT SELECT (id, tenant_id, appointment_id, kind, channel, status, send_at, attempts, last_error, sent_at, created_at)
  ON reminder_jobs TO authenticated;
CREATE POLICY "Tenant reads own reminder jobs" ON reminder_jobs
  FOR SELECT TO authenticated USING (tenant_id = get_auth_tenant_id());

-- 1. Un cambio de hora de la cita invalida su recordatorio ------------------------------------
CREATE FUNCTION reminder_jobs_on_reschedule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.reminder_jobs j
  WHERE j.appointment_id = NEW.id AND j.kind = 'h24' AND j.status IN ('queued', 'skipped', 'failed');
  UPDATE public.reminder_jobs j SET kind = 'h24_superseded'
  WHERE j.appointment_id = NEW.id AND j.kind = 'h24' AND j.status = 'sent';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reminder_jobs_on_reschedule() FROM PUBLIC;
CREATE TRIGGER appointments_reminder_reschedule
  AFTER UPDATE OF start_at ON appointments
  FOR EACH ROW WHEN (OLD.start_at IS DISTINCT FROM NEW.start_at)
  EXECUTE FUNCTION reminder_jobs_on_reschedule();

-- 2. Motivo por el que NO se debe enviar (NULL = se puede) -------------------------------------
CREATE FUNCTION reminder_skip_reason(p_appointment_id UUID, p_now TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN a.id IS NULL THEN 'cita inexistente'
    WHEN a.status NOT IN ('pending', 'confirmed') THEN 'cita no activa'
    WHEN a.start_at <= p_now + interval '3 hours' THEN 'falta poco para la cita'
    WHEN t.subscription_status = 'suspended' THEN 'salon suspendido'
    WHEN NOT t.reminders_email_enabled THEN 'recordatorios apagados'
    WHEN coalesce(t.legal_name, '') = '' OR coalesce(t.legal_address, '') = '' OR coalesce(t.privacy_contact_email, '') = ''
      THEN 'faltan datos legales del salon'
    WHEN c.anonymized_at IS NOT NULL THEN 'cliente anonimizado'
    WHEN c.email IS NULL THEN 'cliente sin correo'
    WHEN coalesce((
      SELECT k.accepted FROM public.consents k
      WHERE k.customer_id = c.id AND k.tenant_id = c.tenant_id AND k.purpose = 'reminders_email'
      ORDER BY k.accepted_at DESC, k.id DESC LIMIT 1
    ), FALSE) IS NOT TRUE THEN 'sin consentimiento'
    ELSE NULL
  END
  FROM public.appointments a
  JOIN public.tenants t ON t.id = a.tenant_id
  JOIN public.customers c ON c.id = a.customer_id AND c.tenant_id = a.tenant_id
  WHERE a.id = p_appointment_id
$$;
REVOKE ALL ON FUNCTION reminder_skip_reason(UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reminder_skip_reason(UUID, TIMESTAMPTZ) TO service_role;

-- 3. Reclamar los recordatorios que toca enviar --------------------------------------------------
-- p_now solo existe para las pruebas (la ruta no lo pasa).
CREATE FUNCTION claim_reminders(p_limit INT DEFAULT 20, p_daily_cap INT DEFAULT 100, p_now TIMESTAMPTZ DEFAULT now())
RETURNS TABLE (
  job_id UUID, tenant_id UUID, appointment_id UUID, attempts INT,
  customer_name TEXT, customer_email TEXT,
  salon_name TEXT, salon_slug TEXT, custom_domain TEXT, timezone TEXT, contact_email TEXT, legal_name TEXT,
  service_name TEXT, staff_name TEXT, start_at TIMESTAMPTZ, cancellation_min_hours INT
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_room INT;
BEGIN
  -- Trabajos que se quedaron en "enviando" (la ruta se cayó a medias) vuelven a la cola.
  UPDATE public.reminder_jobs j SET status = 'queued', locked_at = NULL
  WHERE j.status = 'sending' AND j.locked_at < p_now - interval '15 minutes';

  -- Citas que ya están a 24 h o menos (y a más de 3 h) y todavía no tienen trabajo.
  INSERT INTO public.reminder_jobs (tenant_id, appointment_id, customer_id, send_at)
  SELECT a.tenant_id, a.id, a.customer_id, p_now
  FROM public.appointments a
  JOIN public.tenants t ON t.id = a.tenant_id AND t.reminders_email_enabled
  WHERE a.status IN ('pending', 'confirmed')
    AND a.start_at > p_now + interval '3 hours'
    AND a.start_at <= p_now + interval '24 hours'
  ON CONFLICT (appointment_id, kind, channel) WHERE kind = 'h24' DO NOTHING;

  -- Revalidar lo que sigue en cola: si dejó de cumplir las reglas, se descarta con su motivo.
  UPDATE public.reminder_jobs j SET status = 'skipped', last_error = public.reminder_skip_reason(j.appointment_id, p_now)
  WHERE j.status = 'queued' AND j.kind = 'h24'
    AND public.reminder_skip_reason(j.appointment_id, p_now) IS NOT NULL;

  -- Espacio que queda en el tope diario (enviados y en curso de las últimas 24 h).
  SELECT greatest(least(p_limit, p_daily_cap - count(*)), 0) INTO v_room
  FROM public.reminder_jobs j
  WHERE j.status IN ('sent', 'sending') AND coalesce(j.sent_at, j.locked_at) > p_now - interval '24 hours';

  RETURN QUERY
  WITH picked AS (
    SELECT j.id
    FROM public.reminder_jobs j
    JOIN public.tenants t ON t.id = j.tenant_id
    WHERE j.status = 'queued' AND j.send_at <= p_now
      -- Solo de día en la zona del salón: de 08:00 a 20:59.
      AND extract(hour FROM p_now AT TIME ZONE t.timezone) BETWEEN 8 AND 20
    ORDER BY j.send_at, j.id
    LIMIT v_room
    FOR UPDATE OF j SKIP LOCKED
  ), upd AS (
    UPDATE public.reminder_jobs j
    SET status = 'sending', attempts = j.attempts + 1, locked_at = p_now
    WHERE j.id IN (SELECT picked.id FROM picked)
    RETURNING j.id, j.tenant_id, j.appointment_id, j.customer_id, j.attempts
  )
  SELECT u.id, u.tenant_id, u.appointment_id, u.attempts,
         c.full_name::TEXT, c.email::TEXT,
         t.name::TEXT, t.slug::TEXT, t.custom_domain::TEXT, t.timezone::TEXT, t.privacy_contact_email, t.legal_name,
         s.name::TEXT, m.full_name::TEXT, a.start_at, t.cancellation_min_hours
  FROM upd u
  JOIN public.appointments a ON a.id = u.appointment_id AND a.tenant_id = u.tenant_id
  JOIN public.customers c ON c.id = u.customer_id AND c.tenant_id = u.tenant_id
  JOIN public.tenants t ON t.id = u.tenant_id
  JOIN public.services s ON s.id = a.service_id AND s.tenant_id = a.tenant_id
  JOIN public.tenant_members m ON m.id = a.staff_id AND m.tenant_id = a.tenant_id;
END;
$$;
REVOKE ALL ON FUNCTION claim_reminders(INT, INT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_reminders(INT, INT, TIMESTAMPTZ) TO service_role;

-- 4. Enlace de gestión para el correo ---------------------------------------------------------------
CREATE FUNCTION reminder_prepare(p_job_id UUID, p_manage_hash TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_job public.reminder_jobs%ROWTYPE;
  v_start TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_job FROM public.reminder_jobs j WHERE j.id = p_job_id AND j.status = 'sending';
  IF NOT FOUND THEN RAISE EXCEPTION 'JOB_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT a.start_at INTO v_start FROM public.appointments a WHERE a.id = v_job.appointment_id AND a.tenant_id = v_job.tenant_id;

  INSERT INTO public.appointment_manage_tokens (tenant_id, appointment_id, token_hash, expires_at)
  VALUES (v_job.tenant_id, v_job.appointment_id, p_manage_hash, v_start);
  DELETE FROM public.appointment_manage_tokens t
  WHERE t.appointment_id = v_job.appointment_id
    AND (t.expires_at <= now() OR t.id NOT IN (
      SELECT t2.id FROM public.appointment_manage_tokens t2
      WHERE t2.appointment_id = v_job.appointment_id ORDER BY t2.created_at DESC, t2.id LIMIT 5));
END;
$$;
REVOKE ALL ON FUNCTION reminder_prepare(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reminder_prepare(UUID, TEXT) TO service_role;

-- 5. Registrar el resultado --------------------------------------------------------------------------------
-- p_outcome: sent | retry | failed. retry reintenta con espera creciente (1, 5 y 30 min) hasta 3 intentos.
CREATE FUNCTION complete_reminder(p_job_id UUID, p_outcome TEXT, p_provider_id TEXT DEFAULT NULL, p_error TEXT DEFAULT NULL, p_now TIMESTAMPTZ DEFAULT now())
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_attempts INT;
  v_error TEXT := left(p_error, 200);
BEGIN
  IF p_outcome NOT IN ('sent', 'retry', 'failed') THEN RAISE EXCEPTION 'INVALID_OUTCOME' USING ERRCODE = 'P0001'; END IF;
  SELECT j.attempts INTO v_attempts FROM public.reminder_jobs j WHERE j.id = p_job_id AND j.status = 'sending';
  IF NOT FOUND THEN RAISE EXCEPTION 'JOB_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;

  IF p_outcome = 'sent' THEN
    UPDATE public.reminder_jobs j SET status = 'sent', sent_at = p_now, provider_message_id = p_provider_id, last_error = NULL, locked_at = NULL
    WHERE j.id = p_job_id;
    RETURN 'sent';
  ELSIF p_outcome = 'retry' AND v_attempts < 3 THEN
    UPDATE public.reminder_jobs j
    SET status = 'queued', locked_at = NULL, last_error = v_error,
        send_at = p_now + CASE v_attempts WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes' ELSE interval '30 minutes' END
    WHERE j.id = p_job_id;
    RETURN 'queued';
  ELSE
    UPDATE public.reminder_jobs j SET status = 'failed', last_error = v_error, locked_at = NULL WHERE j.id = p_job_id;
    RETURN 'failed';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION complete_reminder(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complete_reminder(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- 6. Baja desde el enlace del correo -------------------------------------------------------------------------
-- La app verifica la firma del enlace; aquí solo se aplica. p_confirm = false: no cambia nada.
-- outcome: pending | unsubscribed | already | invalid.
CREATE FUNCTION reminder_optout(p_tenant_id UUID, p_job_id UUID, p_confirm BOOLEAN DEFAULT FALSE)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_customer UUID;
  v_latest BOOLEAN;
BEGIN
  SELECT j.customer_id INTO v_customer FROM public.reminder_jobs j WHERE j.id = p_job_id AND j.tenant_id = p_tenant_id;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;

  SELECT k.accepted INTO v_latest FROM public.consents k
  WHERE k.customer_id = v_customer AND k.tenant_id = p_tenant_id AND k.purpose = 'reminders_email'
  ORDER BY k.accepted_at DESC, k.id DESC LIMIT 1;
  IF v_latest IS NOT TRUE THEN RETURN 'already'; END IF;
  IF NOT p_confirm THEN RETURN 'pending'; END IF;

  INSERT INTO public.consents (tenant_id, customer_id, purpose, document_version, accepted)
  VALUES (p_tenant_id, v_customer, 'reminders_email', public.current_legal_version(), FALSE);
  RETURN 'unsubscribed';
END;
$$;
REVOKE ALL ON FUNCTION reminder_optout(UUID, UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reminder_optout(UUID, UUID, BOOLEAN) TO service_role;

-- 7. El dueño enciende o apaga los recordatorios --------------------------------------------------------------
-- Encender exige los datos legales completos (el correo lleva al responsable y su contacto de privacidad).
CREATE FUNCTION set_reminders_email(p_enabled BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_tenant UUID := public.get_auth_tenant_id();
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_tenant IS NULL OR public.get_auth_role() <> 'owner' THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF p_enabled AND NOT EXISTS (
    SELECT 1 FROM public.tenants t
    WHERE t.id = v_tenant AND coalesce(t.legal_name, '') <> '' AND coalesce(t.legal_address, '') <> '' AND coalesce(t.privacy_contact_email, '') <> ''
  ) THEN
    RAISE EXCEPTION 'LEGAL_INCOMPLETE' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.tenants SET reminders_email_enabled = coalesce(p_enabled, FALSE) WHERE id = v_tenant;
END;
$$;
REVOKE ALL ON FUNCTION set_reminders_email(BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_reminders_email(BOOLEAN) TO authenticated;
