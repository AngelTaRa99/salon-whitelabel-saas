-- =============================================================================
-- Sprint 4: caja (corte diario y comisiones) y superadmin
--
-- * cash_movements: inmutables (sin UPDATE), un solo cobro por cita, el cobro de
--   una cita solo si está terminada, y "performed_by" siempre es quien registra.
--   Respeta el flag tenants.features.cash_control.
-- * Funciones superadmin_*: alta y edición de tenants SIN service role. Cada una
--   verifica is_superadmin() (ficha con rol 'superadmin' vinculada a tu cuenta).
--
-- Ver docs/sql-review.md (sección Sprint 4).
-- =============================================================================

-- 1. Caja ------------------------------------------------------------------------
-- Una cita se cobra una sola vez (evita doble clic / dos pestañas).
CREATE UNIQUE INDEX IF NOT EXISTS cash_movements_one_income_per_appointment
  ON cash_movements (appointment_id)
  WHERE appointment_id IS NOT NULL AND type = 'income';

-- Los movimientos no se editan: un error se corrige borrándolo y registrándolo bien.
REVOKE UPDATE ON cash_movements FROM authenticated;

CREATE OR REPLACE FUNCTION enforce_cash_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_enabled BOOLEAN;
  v_status public.appointment_status;
BEGIN
  -- Solo usuarios del panel; el SQL Editor y el service role no se limitan.
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT coalesce((t.features ->> 'cash_control')::boolean, true) INTO v_enabled
  FROM public.tenants t WHERE t.id = NEW.tenant_id;
  IF NOT coalesce(v_enabled, false) THEN
    RAISE EXCEPTION 'CASH_DISABLED' USING ERRCODE = 'P0001';
  END IF;

  -- El movimiento queda a nombre de quien lo registra, no de otra persona.
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members m
    WHERE m.id = NEW.performed_by AND m.tenant_id = NEW.tenant_id AND m.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'INVALID_CASH_MOVEMENT' USING ERRCODE = 'P0001';
  END IF;

  -- Ligado a una cita: solo un ingreso, y solo si la cita ya está terminada.
  IF NEW.appointment_id IS NOT NULL THEN
    SELECT a.status INTO v_status
    FROM public.appointments a
    WHERE a.id = NEW.appointment_id AND a.tenant_id = NEW.tenant_id;
    IF NEW.type <> 'income' OR v_status IS DISTINCT FROM 'completed' THEN
      RAISE EXCEPTION 'INVALID_CASH_MOVEMENT' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION enforce_cash_rules() FROM PUBLIC;

CREATE TRIGGER cash_movements_enforce_rules
  BEFORE INSERT ON cash_movements
  FOR EACH ROW EXECUTE FUNCTION enforce_cash_rules();

-- Consultas de corte por rango de fechas.
CREATE INDEX IF NOT EXISTS appointments_tenant_status_start_idx
  ON appointments (tenant_id, status, start_at);

-- 2. Superadmin --------------------------------------------------------------------
-- Cómo se crea el superadmin: ver docs/sql-review.md (ficha con rol 'superadmin'
-- en un tenant interno "plataforma", con una cuenta distinta a la de cualquier salón).
CREATE OR REPLACE FUNCTION superadmin_guard()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'NOT_SUPERADMIN' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION superadmin_list_tenants()
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  custom_domain TEXT,
  timezone TEXT,
  subscription_status TEXT,
  max_staff INT,
  cash_control BOOLEAN,
  active_staff INT,
  appointments_30d INT,
  owner_email TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.superadmin_guard();
  RETURN QUERY
  SELECT t.id, t.slug::text, t.name::text, t.custom_domain::text, t.timezone::text,
         t.subscription_status::text,
         (t.features ->> 'max_staff')::int,
         coalesce((t.features ->> 'cash_control')::boolean, true),
         (SELECT count(*)::int FROM public.tenant_members m
           WHERE m.tenant_id = t.id AND m.is_active AND m.role IN ('owner', 'staff')),
         (SELECT count(*)::int FROM public.appointments a
           WHERE a.tenant_id = t.id AND a.start_at >= now() - interval '30 days'),
         (SELECT m.email::text FROM public.tenant_members m
           WHERE m.tenant_id = t.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1),
         t.created_at
  FROM public.tenants t
  WHERE t.slug <> 'plataforma'
  ORDER BY t.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION superadmin_create_tenant(
  p_slug TEXT,
  p_name TEXT,
  p_timezone TEXT,
  p_owner_name TEXT,
  p_owner_email TEXT,
  p_custom_domain TEXT DEFAULT NULL,
  p_status public.subscription_status DEFAULT 'trialing'
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
BEGIN
  PERFORM public.superadmin_guard();
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name = p_timezone) THEN
    RAISE EXCEPTION 'INVALID_TIMEZONE' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.tenants (slug, name, timezone, custom_domain, subscription_status)
  VALUES (lower(trim(p_slug)), trim(p_name), p_timezone,
          nullif(lower(trim(coalesce(p_custom_domain, ''))), ''), p_status)
  RETURNING id INTO v_id;

  -- El dueño activa su acceso con ese email (claim_membership al iniciar sesión).
  INSERT INTO public.tenant_members (tenant_id, full_name, email, role)
  VALUES (v_id, trim(p_owner_name), lower(trim(p_owner_email)), 'owner');

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION superadmin_update_tenant(
  p_id UUID,
  p_name TEXT,
  p_custom_domain TEXT,
  p_status public.subscription_status,
  p_max_staff INT,
  p_cash_control BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.superadmin_guard();
  IF p_max_staff IS NULL OR p_max_staff < 1 OR p_max_staff > 100 THEN
    RAISE EXCEPTION 'INVALID_FEATURES' USING ERRCODE = 'P0001';
  END IF;

  -- "|| " conserva cualquier otro flag que ya exista en features.
  UPDATE public.tenants t
  SET name = trim(p_name),
      custom_domain = nullif(lower(trim(coalesce(p_custom_domain, ''))), ''),
      subscription_status = p_status,
      features = t.features || jsonb_build_object('max_staff', p_max_staff, 'cash_control', p_cash_control)
  WHERE t.id = p_id AND t.slug <> 'plataforma';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TENANT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION superadmin_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION superadmin_list_tenants() FROM PUBLIC;
REVOKE ALL ON FUNCTION superadmin_create_tenant(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, public.subscription_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION superadmin_update_tenant(UUID, TEXT, TEXT, public.subscription_status, INT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION superadmin_list_tenants() TO authenticated;
GRANT EXECUTE ON FUNCTION superadmin_create_tenant(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, public.subscription_status) TO authenticated;
GRANT EXECUTE ON FUNCTION superadmin_update_tenant(UUID, TEXT, TEXT, public.subscription_status, INT, BOOLEAN) TO authenticated;
-- superadmin_guard() la llaman las otras funciones (SECURITY DEFINER, como su dueño).
