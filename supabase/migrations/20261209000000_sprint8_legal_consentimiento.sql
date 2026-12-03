-- =============================================================================
-- Sprint 8: aviso de privacidad, términos y consentimiento (LFPDPPP)
--
-- * Responsable de los datos: el salón. Encargada: la plataforma. Por eso el salón
--   captura su razón social, domicilio y correo para solicitudes ARCO (tenants.legal_*)
--   y el dueño acepta los Términos del servicio (accept_service_terms).
-- * legal_versions: versiones publicadas del paquete legal (aviso + términos). El texto
--   vive en el código (src/lib/legal), versionado con git; la base solo conoce la versión.
-- * consents: prueba de qué versión aceptó cada cliente y cuándo, y si pidió recordatorios.
--   Sin políticas ni grants: solo la escribe book_appointment().
-- * book_appointment() exige la versión legal vigente (CONSENT_REQUIRED). La firma cambia
--   (dos parámetros nuevos), así que se BORRA la anterior: si no, quedaría una puerta
--   pública que reserva sin consentimiento.
-- * anonymize_customer(): ejercicio de cancelación (ARCO) sin romper el historial de citas.
-- * tenant_legal_info(): datos públicos del responsable para /privacidad y /terminos.
--
-- Ver docs/sql-review.md (sección Sprint 8). Prueba: supabase/tests/legal.sql.
-- =============================================================================

-- 1. Datos del responsable y términos del servicio ---------------------------------
ALTER TABLE tenants
  ADD COLUMN legal_name TEXT CONSTRAINT tenants_legal_name_len CHECK (char_length(legal_name) BETWEEN 2 AND 200),
  ADD COLUMN legal_address TEXT CONSTRAINT tenants_legal_address_len CHECK (char_length(legal_address) BETWEEN 5 AND 400),
  ADD COLUMN privacy_contact_email TEXT
    CONSTRAINT tenants_privacy_email_format CHECK (privacy_contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(privacy_contact_email) <= 255),
  ADD COLUMN service_terms_version TEXT,
  ADD COLUMN service_terms_accepted_at TIMESTAMPTZ;

-- El dueño edita sus datos legales; la aceptación de términos NO se edita directo
-- (solo con accept_service_terms(), que pone la hora del servidor).
GRANT UPDATE (legal_name, legal_address, privacy_contact_email) ON tenants TO authenticated;

ALTER TABLE customers ADD COLUMN anonymized_at TIMESTAMPTZ;

-- 2. Versiones del paquete legal -----------------------------------------------------
CREATE TABLE legal_versions (
  version TEXT PRIMARY KEY CHECK (version ~ '^[A-Za-z0-9._-]{1,40}$'),
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE legal_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON legal_versions FROM PUBLIC, anon, authenticated;

-- Debe coincidir con LEGAL_VERSION en src/lib/legal/version.ts.
INSERT INTO legal_versions (version) VALUES ('2026-12-v1');

CREATE FUNCTION current_legal_version()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT v.version FROM public.legal_versions v ORDER BY v.published_at DESC, v.version DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION current_legal_version() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION current_legal_version() TO anon, authenticated;

-- 3. Consentimientos -------------------------------------------------------------------
CREATE TABLE consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  appointment_id UUID,
  purpose TEXT NOT NULL CHECK (purpose IN ('privacy_notice', 'terms', 'reminders_email', 'reminders_whatsapp')),
  document_version TEXT NOT NULL REFERENCES legal_versions (version),
  accepted BOOLEAN NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Un consentimiento no puede apuntar a un cliente de otro tenant.
  CONSTRAINT consents_customer_fk FOREIGN KEY (customer_id, tenant_id)
    REFERENCES customers (id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT consents_appointment_fk FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX consents_customer_idx ON consents (customer_id, accepted_at DESC);
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON consents FROM PUBLIC, anon, authenticated;

-- 4. Reserva pública con consentimiento -----------------------------------------------
-- Error nuevo: CONSENT_REQUIRED.
DROP FUNCTION book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT);

CREATE FUNCTION book_appointment(
  p_tenant_id UUID,
  p_service_id UUID,
  p_staff_id UUID,
  p_start_at TIMESTAMPTZ,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_customer_email TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_legal_version TEXT DEFAULT NULL,
  p_consent_reminders BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  appointment_id UUID,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  total_price NUMERIC,
  service_name VARCHAR,
  staff_name VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_tz TEXT;
  v_service public.services%ROWTYPE;
  v_staff_name VARCHAR;
  v_end TIMESTAMPTZ;
  v_local_start TIMESTAMP;
  v_local_end TIMESTAMP;
  v_name TEXT := btrim(coalesce(p_customer_name, ''));
  v_phone TEXT := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  v_email TEXT := nullif(lower(btrim(coalesce(p_customer_email, ''))), '');
  v_notes TEXT := nullif(btrim(coalesce(p_notes, '')), '');
  v_customer_id UUID;
  v_appointment_id UUID;
  v_count INT;
BEGIN
  -- Tenant existente y no suspendido.
  SELECT t.timezone INTO v_tz
  FROM public.tenants t
  WHERE t.id = p_tenant_id AND t.subscription_status <> 'suspended';
  IF v_tz IS NULL THEN
    RAISE EXCEPTION 'TENANT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  -- Consentimiento (Sprint 8): sin aceptar la versión legal vigente no hay reserva,
  -- aunque alguien llame a la función directamente sin pasar por la app.
  IF p_legal_version IS NULL OR p_legal_version IS DISTINCT FROM public.current_legal_version() THEN
    RAISE EXCEPTION 'CONSENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  -- Datos del cliente.
  IF length(v_name) NOT BETWEEN 2 AND 120
     OR length(v_phone) NOT BETWEEN 10 AND 15
     OR (v_email IS NOT NULL AND (length(v_email) > 255 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
     OR length(coalesce(v_notes, '')) > 500 THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER' USING ERRCODE = 'P0001';
  END IF;

  -- Servicio activo del mismo tenant.
  SELECT s.* INTO v_service
  FROM public.services s
  WHERE s.id = p_service_id AND s.tenant_id = p_tenant_id AND s.is_active;
  IF v_service.id IS NULL THEN
    RAISE EXCEPTION 'SERVICE_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  -- Staff activo del mismo tenant que presta ese servicio.
  SELECT m.full_name INTO v_staff_name
  FROM public.tenant_members m
  JOIN public.staff_services ss
    ON ss.staff_id = m.id AND ss.service_id = v_service.id AND ss.tenant_id = p_tenant_id
  WHERE m.id = p_staff_id AND m.tenant_id = p_tenant_id
    AND m.is_active AND m.role IN ('owner', 'staff');
  IF v_staff_name IS NULL THEN
    RAISE EXCEPTION 'STAFF_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  -- Ventana de reserva: desde ahora y hasta 60 días.
  IF p_start_at IS NULL OR p_start_at <= now() OR p_start_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'OUT_OF_WINDOW' USING ERRCODE = 'P0001';
  END IF;

  -- La cita ocupa duración + buffer (el buffer queda dentro de la constraint de
  -- exclusión, así nadie puede reservar encima del tiempo de limpieza/preparación).
  v_end := p_start_at + make_interval(mins => v_service.duration_minutes + v_service.buffer_minutes);

  -- Dentro del horario laboral del staff, en la zona horaria del tenant.
  v_local_start := p_start_at AT TIME ZONE v_tz;
  v_local_end := v_end AT TIME ZONE v_tz;
  IF v_local_end::date <> v_local_start::date AND v_local_end::time <> time '00:00' THEN
    RAISE EXCEPTION 'OUTSIDE_WORKING_HOURS' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.working_hours w
    WHERE w.staff_id = p_staff_id AND w.tenant_id = p_tenant_id AND w.is_working_day
      AND w.day_of_week = extract(dow FROM v_local_start)::int
      AND v_local_start::time >= w.start_time
      AND (v_local_end - v_local_start::date) <= w.end_time::interval
  ) THEN
    RAISE EXCEPTION 'OUTSIDE_WORKING_HOURS' USING ERRCODE = 'P0001';
  END IF;

  -- La constraint de exclusión no cubre time_blocks: se valida aquí.
  IF EXISTS (
    SELECT 1 FROM public.time_blocks b
    WHERE b.staff_id = p_staff_id AND b.tenant_id = p_tenant_id
      AND b.start_at < v_end AND b.end_at > p_start_at
  ) THEN
    RAISE EXCEPTION 'SLOT_TAKEN' USING ERRCODE = 'P0001';
  END IF;

  -- Anti-spam por teléfono: máximo 3 citas futuras activas en el tenant.
  SELECT count(*) INTO v_count
  FROM public.appointments a
  JOIN public.customers c ON c.id = a.customer_id
  WHERE a.tenant_id = p_tenant_id AND c.tenant_id = p_tenant_id AND c.phone = v_phone
    AND a.start_at > now() AND a.status IN ('pending', 'confirmed');
  IF v_count >= 3 THEN
    RAISE EXCEPTION 'TOO_MANY_BOOKINGS' USING ERRCODE = 'P0001';
  END IF;

  -- Anti-spam por tenant: máximo 30 reservas públicas por hora.
  SELECT count(*) INTO v_count
  FROM public.appointments a
  WHERE a.tenant_id = p_tenant_id AND a.source = 'public'
    AND a.created_at > now() - interval '1 hour';
  IF v_count >= 30 THEN
    RAISE EXCEPTION 'TENANT_RATE_LIMIT' USING ERRCODE = 'P0001';
  END IF;

  -- Cliente: se reutiliza por teléfono. No se sobrescriben datos existentes
  -- (anon no debe poder editar la ficha de un cliente ajeno).
  SELECT c.id INTO v_customer_id
  FROM public.customers c
  WHERE c.tenant_id = p_tenant_id AND c.phone = v_phone
  ORDER BY c.created_at
  LIMIT 1;
  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (tenant_id, full_name, phone, email)
    VALUES (p_tenant_id, v_name, v_phone, v_email)
    RETURNING id INTO v_customer_id;
  END IF;

  BEGIN
    INSERT INTO public.appointments
      (tenant_id, service_id, staff_id, customer_id, start_at, end_at, status, total_price, notes, source)
    VALUES
      (p_tenant_id, v_service.id, p_staff_id, v_customer_id, p_start_at, v_end, 'pending',
       v_service.price, v_notes, 'public')
    RETURNING id INTO v_appointment_id;
  EXCEPTION WHEN exclusion_violation THEN
    -- prevent_staff_overbooking: otra persona tomó el horario al mismo tiempo.
    RAISE EXCEPTION 'SLOT_TAKEN' USING ERRCODE = 'P0001';
  END;

  -- Prueba de aceptación, en la misma transacción que la cita.
  INSERT INTO public.consents (tenant_id, customer_id, appointment_id, purpose, document_version, accepted)
  VALUES
    (p_tenant_id, v_customer_id, v_appointment_id, 'privacy_notice', p_legal_version, TRUE),
    (p_tenant_id, v_customer_id, v_appointment_id, 'terms', p_legal_version, TRUE),
    (p_tenant_id, v_customer_id, v_appointment_id, 'reminders_email', p_legal_version,
     coalesce(p_consent_reminders, FALSE) AND v_email IS NOT NULL);

  RETURN QUERY SELECT v_appointment_id, p_start_at, v_end, v_service.price,
                      v_service.name, v_staff_name;
END;
$$;

REVOKE ALL ON FUNCTION book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
  TO anon, authenticated;

-- 5. Datos públicos del responsable ----------------------------------------------------
CREATE FUNCTION tenant_legal_info(p_tenant_id UUID)
RETURNS TABLE (salon_name TEXT, legal_name TEXT, legal_address TEXT, privacy_contact_email TEXT)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT t.name::TEXT, t.legal_name, t.legal_address, t.privacy_contact_email
  FROM public.tenants t
  WHERE t.id = p_tenant_id AND t.subscription_status <> 'suspended'
$$;
REVOKE ALL ON FUNCTION tenant_legal_info(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_legal_info(UUID) TO anon, authenticated;

-- 6. Aceptación de los Términos del servicio por el dueño --------------------------------
CREATE FUNCTION accept_service_terms(p_version TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_tenant UUID := public.get_auth_tenant_id();
  v_at TIMESTAMPTZ := now();
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_tenant IS NULL OR public.get_auth_role() <> 'owner' THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF p_version IS DISTINCT FROM public.current_legal_version() THEN
    RAISE EXCEPTION 'CONSENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.tenants SET service_terms_version = p_version, service_terms_accepted_at = v_at
  WHERE id = v_tenant;
  RETURN v_at;
END;
$$;
REVOKE ALL ON FUNCTION accept_service_terms(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION accept_service_terms(TEXT) TO authenticated;

-- 7. Anonimizar un cliente (derecho de cancelación) -------------------------------------
-- Quita nombre, teléfono, correo y notas (también las de sus citas) pero conserva las
-- citas y la caja. El teléfono queda como un valor único que nadie puede reutilizar.
-- Solo el dueño del salón. No es reversible.
CREATE FUNCTION anonymize_customer(p_customer_id UUID)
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

  UPDATE public.customers c
  SET full_name = 'Cliente eliminado',
      phone = 'ELIMINADO-' || substr(replace(c.id::text, '-', ''), 1, 12),
      email = NULL,
      notes = NULL,
      anonymized_at = coalesce(c.anonymized_at, now())
  WHERE c.id = p_customer_id AND c.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.appointments a SET notes = NULL
  WHERE a.customer_id = p_customer_id AND a.tenant_id = v_tenant;

  -- Los enlaces de confirmación ya enviados dejan de servir.
  DELETE FROM public.appointment_confirmation_tokens t
  WHERE t.tenant_id = v_tenant
    AND t.appointment_id IN (SELECT a.id FROM public.appointments a WHERE a.customer_id = p_customer_id AND a.tenant_id = v_tenant);
END;
$$;
REVOKE ALL ON FUNCTION anonymize_customer(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION anonymize_customer(UUID) TO authenticated;
