-- =============================================================================
-- Sprint 9: el cliente cancela o reprograma su cita con un enlace seguro
--
-- Mismo patrón que la confirmación (Sprint 6): token de 256 bits generado en la app, en la
-- base solo su hash SHA-256, tabla sin grants y funciones SECURITY DEFINER como única puerta
-- pública (anon). Token de TABLA APARTE: lo entregado en el Sprint 6 no se toca.
--
-- * El token vence al empezar la cita (si la cita se mueve, su vencimiento se mueve con ella).
-- * Cancelar y reprogramar solo hasta tenants.cancellation_min_hours antes (24 h por defecto,
--   decisión de Angel); después, "contacta al salón".
-- * Máximo 2 reprogramaciones por cita. Reprogramar es UN solo UPDATE: la restricción de
--   exclusión anti-empalme decide, así que dos clientes al mismo hueco no pueden ganar los dos.
-- * Las funciones no distinguen "no existe" de "es de otro salón" y devuelven solo servicio,
--   especialista y hora: nunca teléfono, correo, notas ni precio.
-- * La vista (GET) no cambia nada: las vistas previas de WhatsApp o antivirus no cancelan.
--
-- Ver docs/sql-review.md (sección Sprint 9). Prueba: supabase/tests/manage.sql.
-- =============================================================================

ALTER TABLE tenants
  ADD COLUMN cancellation_min_hours INT NOT NULL DEFAULT 24
    CONSTRAINT tenants_cancellation_min_hours_range CHECK (cancellation_min_hours BETWEEN 0 AND 168);
-- Lo cambia el dueño (a futuro desde el panel) con la política de update que ya existe.
GRANT UPDATE (cancellation_min_hours) ON tenants TO authenticated;

ALTER TABLE appointments
  ADD COLUMN cancelled_by TEXT CONSTRAINT appointments_cancelled_by_valid CHECK (cancelled_by IN ('customer', 'staff')),
  ADD COLUMN cancelled_at TIMESTAMPTZ,
  ADD COLUMN reschedule_count INT NOT NULL DEFAULT 0 CONSTRAINT appointments_reschedule_count_nonneg CHECK (reschedule_count >= 0);

CREATE TABLE appointment_manage_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  appointment_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- FK compuesta: el token no puede apuntar a una cita de otro tenant.
  CONSTRAINT manage_tokens_appointment_fk FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX manage_tokens_appointment_idx ON appointment_manage_tokens (appointment_id, created_at DESC);
ALTER TABLE appointment_manage_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON appointment_manage_tokens FROM PUBLIC, anon, authenticated;

-- 1. Emitir un token (panel) --------------------------------------------------------------
-- Cada envío crea uno nuevo sin invalidar los anteriores; se conservan los 5 más recientes.
CREATE FUNCTION issue_manage_token(p_appointment_id UUID, p_token_hash TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_tenant UUID := public.get_auth_tenant_id();
  v_start TIMESTAMPTZ;
  v_status public.appointment_status;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_tenant IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT a.start_at, a.status INTO v_start, v_status
  FROM public.appointments a
  WHERE a.id = p_appointment_id AND a.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'APPOINTMENT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_status NOT IN ('pending', 'confirmed') OR v_start <= now() THEN
    RAISE EXCEPTION 'NOT_MANAGEABLE' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.appointment_manage_tokens (tenant_id, appointment_id, token_hash, expires_at)
  VALUES (v_tenant, p_appointment_id, p_token_hash, v_start);

  DELETE FROM public.appointment_manage_tokens t
  WHERE t.appointment_id = p_appointment_id
    AND (t.expires_at <= now()
         OR t.id NOT IN (
           SELECT t2.id FROM public.appointment_manage_tokens t2
           WHERE t2.appointment_id = p_appointment_id
           ORDER BY t2.created_at DESC, t2.id LIMIT 5));
  RETURN v_start;
END;
$$;
REVOKE ALL ON FUNCTION issue_manage_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_manage_token(UUID, TEXT) TO authenticated;

-- 2. Ver la cita con el token (público, solo lectura) ----------------------------------------
-- outcome: ok | cancelled | expired | unavailable | invalid. Solo ok y cancelled traen datos.
-- reschedules_left: reprogramaciones que le quedan (0 si ya no puede).
CREATE FUNCTION manage_view_by_token(p_tenant_id UUID, p_token_hash TEXT)
RETURNS TABLE (
  outcome TEXT, service_id UUID, staff_id UUID, service_name TEXT, staff_name TEXT, start_at TIMESTAMPTZ,
  status TEXT, can_change BOOLEAN, change_deadline TIMESTAMPTZ, reschedules_left INT
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_appt_id UUID;
  v_expires TIMESTAMPTZ;
  v_status public.appointment_status;
  v_start TIMESTAMPTZ;
  v_service UUID;
  v_staff UUID;
  v_count INT;
  v_hours INT;
  v_deadline TIMESTAMPTZ;
  v_left INT;
BEGIN
  IF p_tenant_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TEXT, NULL::BOOLEAN, NULL::TIMESTAMPTZ, NULL::INT;
    RETURN;
  END IF;

  -- Mismo resultado para token inexistente y token de otro salón.
  SELECT a.id, t.expires_at, a.status, a.start_at, a.service_id, a.staff_id, a.reschedule_count, x.cancellation_min_hours
    INTO v_appt_id, v_expires, v_status, v_start, v_service, v_staff, v_count, v_hours
  FROM public.appointment_manage_tokens t
  JOIN public.appointments a ON a.id = t.appointment_id AND a.tenant_id = t.tenant_id
  JOIN public.tenants x ON x.id = t.tenant_id
  WHERE t.token_hash = p_token_hash AND t.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TEXT, NULL::BOOLEAN, NULL::TIMESTAMPTZ, NULL::INT;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tenants x WHERE x.id = p_tenant_id AND x.subscription_status = 'suspended')
     OR v_status NOT IN ('pending', 'confirmed', 'cancelled') THEN
    RETURN QUERY SELECT 'unavailable'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TEXT, NULL::BOOLEAN, NULL::TIMESTAMPTZ, NULL::INT;
    RETURN;
  END IF;
  IF v_status <> 'cancelled' AND (v_expires <= now() OR v_start <= now()) THEN
    RETURN QUERY SELECT 'expired'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ, NULL::TEXT, NULL::BOOLEAN, NULL::TIMESTAMPTZ, NULL::INT;
    RETURN;
  END IF;

  v_deadline := v_start - make_interval(hours => v_hours);
  v_left := greatest(2 - v_count, 0);
  RETURN QUERY
  SELECT CASE WHEN v_status = 'cancelled' THEN 'cancelled' ELSE 'ok' END::TEXT,
         v_service, v_staff,
         (SELECT s.name::TEXT FROM public.services s WHERE s.id = v_service AND s.tenant_id = p_tenant_id),
         (SELECT m.full_name::TEXT FROM public.tenant_members m WHERE m.id = v_staff AND m.tenant_id = p_tenant_id),
         v_start,
         v_status::TEXT,
         (v_status <> 'cancelled' AND now() <= v_deadline),
         v_deadline,
         v_left;
END;
$$;
REVOKE ALL ON FUNCTION manage_view_by_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION manage_view_by_token(UUID, TEXT) TO anon, authenticated;

-- 3. Cancelar con el token (público) -----------------------------------------------------------
-- outcome: cancelled | already_cancelled | too_late | expired | unavailable | invalid. Idempotente.
CREATE FUNCTION manage_cancel_by_token(p_tenant_id UUID, p_token_hash TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_appt_id UUID;
  v_expires TIMESTAMPTZ;
  v_status public.appointment_status;
  v_start TIMESTAMPTZ;
  v_hours INT;
BEGIN
  IF p_tenant_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN 'invalid';
  END IF;

  SELECT a.id, t.expires_at, a.status, a.start_at, x.cancellation_min_hours
    INTO v_appt_id, v_expires, v_status, v_start, v_hours
  FROM public.appointment_manage_tokens t
  JOIN public.appointments a ON a.id = t.appointment_id AND a.tenant_id = t.tenant_id
  JOIN public.tenants x ON x.id = t.tenant_id
  WHERE t.token_hash = p_token_hash AND t.tenant_id = p_tenant_id;
  IF NOT FOUND THEN RETURN 'invalid'; END IF;

  IF EXISTS (SELECT 1 FROM public.tenants x WHERE x.id = p_tenant_id AND x.subscription_status = 'suspended') THEN
    RETURN 'unavailable';
  END IF;
  IF v_status = 'cancelled' THEN RETURN 'already_cancelled'; END IF;
  IF v_status NOT IN ('pending', 'confirmed') THEN RETURN 'unavailable'; END IF;
  IF v_expires <= now() OR v_start <= now() THEN RETURN 'expired'; END IF;
  IF now() > v_start - make_interval(hours => v_hours) THEN RETURN 'too_late'; END IF;

  -- Condición de estado en el UPDATE: dos clics a la vez cancelan una sola vez.
  UPDATE public.appointments a
  SET status = 'cancelled', cancelled_by = 'customer', cancelled_at = now()
  WHERE a.id = v_appt_id AND a.tenant_id = p_tenant_id AND a.status IN ('pending', 'confirmed');
  IF NOT FOUND THEN RETURN 'already_cancelled'; END IF;

  -- El enlace ya no sirve para nada más; los de confirmación tampoco.
  DELETE FROM public.appointment_confirmation_tokens c WHERE c.appointment_id = v_appt_id AND c.tenant_id = p_tenant_id;
  RETURN 'cancelled';
END;
$$;
REVOKE ALL ON FUNCTION manage_cancel_by_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION manage_cancel_by_token(UUID, TEXT) TO anon, authenticated;

-- 4. Reprogramar con el token (público) --------------------------------------------------------
-- Mismo servicio y especialista; nueva hora de inicio. Valida lo mismo que book_appointment:
-- ventana de reserva, horario laboral en la zona del salón y bloqueos; el empalme con otras
-- citas lo decide la restricción de exclusión (un solo UPDATE).
-- outcome: rescheduled | unchanged | too_late | limit_reached | out_of_window | outside_hours |
--          slot_taken | expired | unavailable | invalid.
CREATE FUNCTION manage_reschedule_by_token(p_tenant_id UUID, p_token_hash TEXT, p_new_start TIMESTAMPTZ)
RETURNS TABLE (outcome TEXT, start_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_appt_id UUID;
  v_expires TIMESTAMPTZ;
  v_status public.appointment_status;
  v_start TIMESTAMPTZ;
  v_service UUID;
  v_staff UUID;
  v_count INT;
  v_hours INT;
  v_tz TEXT;
  v_duration INT;
  v_buffer INT;
  v_end TIMESTAMPTZ;
  v_local_start TIMESTAMP;
  v_local_end TIMESTAMP;
BEGIN
  IF p_tenant_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;

  SELECT a.id, t.expires_at, a.status, a.start_at, a.service_id, a.staff_id, a.reschedule_count,
         x.cancellation_min_hours, x.timezone
    INTO v_appt_id, v_expires, v_status, v_start, v_service, v_staff, v_count, v_hours, v_tz
  FROM public.appointment_manage_tokens t
  JOIN public.appointments a ON a.id = t.appointment_id AND a.tenant_id = t.tenant_id
  JOIN public.tenants x ON x.id = t.tenant_id
  WHERE t.token_hash = p_token_hash AND t.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tenants x WHERE x.id = p_tenant_id AND x.subscription_status = 'suspended')
     OR v_status NOT IN ('pending', 'confirmed') THEN
    RETURN QUERY SELECT 'unavailable'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;
  IF v_expires <= now() OR v_start <= now() THEN
    RETURN QUERY SELECT 'expired'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;
  IF now() > v_start - make_interval(hours => v_hours) THEN
    RETURN QUERY SELECT 'too_late'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;
  IF v_count >= 2 THEN
    RETURN QUERY SELECT 'limit_reached'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;
  IF p_new_start IS NULL OR p_new_start <= now() OR p_new_start > now() + interval '60 days' THEN
    RETURN QUERY SELECT 'out_of_window'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;
  IF p_new_start = v_start THEN
    RETURN QUERY SELECT 'unchanged'::TEXT, v_start; RETURN;
  END IF;

  SELECT s.duration_minutes, s.buffer_minutes INTO v_duration, v_buffer
  FROM public.services s WHERE s.id = v_service AND s.tenant_id = p_tenant_id;
  v_end := p_new_start + make_interval(mins => v_duration + v_buffer);

  -- Horario laboral del especialista, en la zona del salón (misma regla que book_appointment).
  v_local_start := p_new_start AT TIME ZONE v_tz;
  v_local_end := v_end AT TIME ZONE v_tz;
  IF (v_local_end::date <> v_local_start::date AND v_local_end::time <> time '00:00')
     OR NOT EXISTS (
       SELECT 1 FROM public.working_hours w
       WHERE w.staff_id = v_staff AND w.tenant_id = p_tenant_id AND w.is_working_day
         AND w.day_of_week = extract(dow FROM v_local_start)::int
         AND v_local_start::time >= w.start_time
         AND (v_local_end - v_local_start::date) <= w.end_time::interval
     ) THEN
    RETURN QUERY SELECT 'outside_hours'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.time_blocks b
    WHERE b.staff_id = v_staff AND b.tenant_id = p_tenant_id AND b.start_at < v_end AND b.end_at > p_new_start
  ) THEN
    RETURN QUERY SELECT 'slot_taken'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END IF;

  BEGIN
    UPDATE public.appointments a
    SET start_at = p_new_start, end_at = v_end, reschedule_count = a.reschedule_count + 1
    WHERE a.id = v_appt_id AND a.tenant_id = p_tenant_id
      AND a.status IN ('pending', 'confirmed') AND a.reschedule_count < 2;
    IF NOT FOUND THEN
      RETURN QUERY SELECT 'unavailable'::TEXT, NULL::TIMESTAMPTZ; RETURN;
    END IF;
  EXCEPTION WHEN exclusion_violation THEN
    -- prevent_staff_overbooking: otra persona tomó ese horario.
    RETURN QUERY SELECT 'slot_taken'::TEXT, NULL::TIMESTAMPTZ; RETURN;
  END;

  -- Los enlaces de esta cita vencen con su nueva hora (los de confirmación quedan atados a la vieja).
  UPDATE public.appointment_manage_tokens t SET expires_at = p_new_start
  WHERE t.appointment_id = v_appt_id AND t.tenant_id = p_tenant_id;
  DELETE FROM public.appointment_confirmation_tokens c WHERE c.appointment_id = v_appt_id AND c.tenant_id = p_tenant_id;

  RETURN QUERY SELECT 'rescheduled'::TEXT, p_new_start;
END;
$$;
REVOKE ALL ON FUNCTION manage_reschedule_by_token(UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION manage_reschedule_by_token(UUID, TEXT, TIMESTAMPTZ) TO anon, authenticated;
