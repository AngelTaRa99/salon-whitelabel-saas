-- =============================================================================
-- Sprint 6: confirmación de la cita por el propio cliente (enlace en WhatsApp)
--
-- * El panel genera un token aleatorio (256 bits) por envío de WhatsApp. En la base
--   solo se guarda su hash SHA-256: una filtración de la tabla no sirve para confirmar.
-- * El token vence a los 7 días o al empezar la cita, lo que ocurra primero, y
--   pertenece a una sola cita y a un solo tenant.
-- * confirmation_by_token() es la única puerta pública (anon): solo puede pasar una
--   cita de 'pending' a 'confirmed' y devuelve únicamente servicio, especialista y hora
--   de esa cita. Es idempotente y no distingue "no existe" de "es de otro salón".
-- * La tabla no tiene políticas ni grants: solo se toca vía las dos funciones.
--
-- Ver docs/sql-review.md (sección Sprint 6). Prueba: supabase/tests/confirmation.sql.
-- =============================================================================

CREATE TABLE appointment_confirmation_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  appointment_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- FK compuesta: el token no puede apuntar a una cita de otro tenant.
  CONSTRAINT confirmation_tokens_appointment_fk FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments (id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX confirmation_tokens_appointment_idx ON appointment_confirmation_tokens (appointment_id, created_at DESC);

ALTER TABLE appointment_confirmation_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON appointment_confirmation_tokens FROM PUBLIC, anon, authenticated;

-- 1. Emitir un token (panel) ------------------------------------------------------
-- El token se genera en el servidor de la app; aquí llega solo su hash. Cada envío
-- crea uno nuevo sin invalidar los anteriores (un mensaje ya enviado sigue
-- funcionando); se conservan los 5 más recientes por cita.
CREATE OR REPLACE FUNCTION issue_confirmation_token(p_appointment_id UUID, p_token_hash TEXT)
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
  v_expires TIMESTAMPTZ;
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

  v_expires := least(v_start, now() + interval '7 days');
  IF v_status <> 'pending' OR v_expires <= now() THEN
    RAISE EXCEPTION 'NOT_CONFIRMABLE' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.appointment_confirmation_tokens (tenant_id, appointment_id, token_hash, expires_at)
  VALUES (v_tenant, p_appointment_id, p_token_hash, v_expires);

  DELETE FROM public.appointment_confirmation_tokens t
  WHERE t.appointment_id = p_appointment_id
    AND (t.expires_at <= now()
         OR t.id NOT IN (
           SELECT t2.id FROM public.appointment_confirmation_tokens t2
           WHERE t2.appointment_id = p_appointment_id
           ORDER BY t2.created_at DESC, t2.id LIMIT 5));
  RETURN v_expires;
END;
$$;

REVOKE ALL ON FUNCTION issue_confirmation_token(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_confirmation_token(UUID, TEXT) TO authenticated;

-- 2. Ver / confirmar con el token (público) ---------------------------------------
-- p_confirm = false: solo consulta (la página GET no cambia nada, así las vistas
-- previas de WhatsApp o antivirus no confirman por accidente).
-- outcome: pending | confirmed | already_confirmed | expired | unavailable | invalid.
-- Solo pending, confirmed y already_confirmed traen datos de la cita.
CREATE OR REPLACE FUNCTION confirmation_by_token(p_tenant_id UUID, p_token_hash TEXT, p_confirm BOOLEAN DEFAULT FALSE)
RETURNS TABLE (outcome TEXT, service_name TEXT, staff_name TEXT, start_at TIMESTAMPTZ)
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
  v_outcome TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Mismo resultado para token inexistente y token de otro salón.
  SELECT a.id, t.expires_at, a.status, a.start_at, a.service_id, a.staff_id
    INTO v_appt_id, v_expires, v_status, v_start, v_service, v_staff
  FROM public.appointment_confirmation_tokens t
  JOIN public.appointments a ON a.id = t.appointment_id AND a.tenant_id = t.tenant_id
  WHERE t.token_hash = p_token_hash AND t.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tenants x WHERE x.id = p_tenant_id AND x.subscription_status = 'suspended') THEN
    RETURN QUERY SELECT 'unavailable'::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_status = 'confirmed' THEN
    v_outcome := 'already_confirmed';
  ELSIF v_status <> 'pending' THEN
    RETURN QUERY SELECT 'unavailable'::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  ELSIF v_expires <= now() OR v_start <= now() THEN
    RETURN QUERY SELECT 'expired'::TEXT, NULL::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  ELSIF p_confirm THEN
    -- Condición de estado en el UPDATE: dos clics a la vez confirman una sola vez.
    UPDATE public.appointments a SET status = 'confirmed'
    WHERE a.id = v_appt_id AND a.tenant_id = p_tenant_id AND a.status = 'pending';
    v_outcome := CASE WHEN FOUND THEN 'confirmed' ELSE 'already_confirmed' END;
  ELSE
    v_outcome := 'pending';
  END IF;

  RETURN QUERY
  SELECT v_outcome,
         (SELECT s.name::TEXT FROM public.services s WHERE s.id = v_service AND s.tenant_id = p_tenant_id),
         (SELECT m.full_name::TEXT FROM public.tenant_members m WHERE m.id = v_staff AND m.tenant_id = p_tenant_id),
         v_start;
END;
$$;

REVOKE ALL ON FUNCTION confirmation_by_token(UUID, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION confirmation_by_token(UUID, TEXT, BOOLEAN) TO anon, authenticated;
