-- =============================================================================
-- Sprint 2: motor de disponibilidad y reserva pública
--
-- * tenants.whatsapp_phone: número al que el cliente envía el resumen (wa.me).
-- * services.category: agrupa servicios en el portal público.
-- * appointments.source: distingue reservas públicas (rate limit) de las del panel.
-- * book_appointment(): única vía para que anon cree citas. Valida en servidor
--   tenant, servicio, staff, horario laboral, bloqueos, ventana de reserva y
--   límites anti-spam. Precio y hora de fin salen del servicio, nunca del cliente.
--
-- Ver docs/sql-review.md (sección Sprint 2).
-- =============================================================================

-- 1. Columnas nuevas ----------------------------------------------------------
ALTER TABLE tenants
  ADD COLUMN whatsapp_phone VARCHAR(20)
    CONSTRAINT tenants_whatsapp_phone_digits CHECK (whatsapp_phone ~ '^[0-9]{10,15}$');

-- El owner puede editar su WhatsApp junto con el branding.
GRANT UPDATE (whatsapp_phone) ON tenants TO authenticated;

ALTER TABLE services ADD COLUMN category VARCHAR(100);

ALTER TABLE appointments
  ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'admin'
    CONSTRAINT appointments_source_valid CHECK (source IN ('public', 'admin'));

-- Para el límite por teléfono y por tenant.
CREATE INDEX appointments_tenant_created_idx ON appointments (tenant_id, created_at)
  WHERE source = 'public';

-- 2. resolve_tenant ahora devuelve whatsapp_phone -------------------------------
-- Cambia el tipo de retorno, así que hay que recrearla.
DROP FUNCTION resolve_tenant(TEXT, TEXT);

CREATE FUNCTION resolve_tenant(p_slug TEXT DEFAULT NULL, p_domain TEXT DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  slug VARCHAR,
  name VARCHAR,
  brand_colors JSONB,
  timezone VARCHAR,
  is_suspended BOOLEAN,
  whatsapp_phone VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT t.id, t.slug, t.name, t.brand_colors, t.timezone,
         (t.subscription_status = 'suspended'), t.whatsapp_phone
  FROM public.tenants t
  WHERE (p_domain IS NOT NULL AND t.custom_domain = lower(p_domain))
     OR (p_domain IS NULL AND p_slug IS NOT NULL AND t.slug = lower(p_slug))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION resolve_tenant(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_tenant(TEXT, TEXT) TO anon, authenticated;

-- 3. Reserva pública ------------------------------------------------------------
-- Errores: se lanzan con ERRCODE P0001 y un código legible en MESSAGE que la app
-- traduce (TENANT_UNAVAILABLE, SERVICE_UNAVAILABLE, STAFF_UNAVAILABLE,
-- OUT_OF_WINDOW, OUTSIDE_WORKING_HOURS, SLOT_TAKEN, INVALID_CUSTOMER,
-- TOO_MANY_BOOKINGS, TENANT_RATE_LIMIT).
CREATE OR REPLACE FUNCTION book_appointment(
  p_tenant_id UUID,
  p_service_id UUID,
  p_staff_id UUID,
  p_start_at TIMESTAMPTZ,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_customer_email TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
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

  RETURN QUERY SELECT v_appointment_id, p_start_at, v_end, v_service.price,
                      v_service.name, v_staff_name;
END;
$$;

REVOKE ALL ON FUNCTION book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT)
  TO anon, authenticated;
