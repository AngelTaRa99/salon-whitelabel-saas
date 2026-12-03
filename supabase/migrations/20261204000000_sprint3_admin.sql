-- =============================================================================
-- Sprint 3: panel de administración y operación
--
-- * claim_membership(): vincula la cuenta de Supabase Auth con su ficha en
--   tenant_members (por email confirmado). Así el dueño da de alta al personal
--   en el panel y cada quien activa su acceso con su propio correo.
-- * tenant_members: el owner ya no puede escribir user_id (solo vía
--   claim_membership) ni quitarse a sí mismo el rol o el acceso.
-- * Límite de personal activo según tenants.features.max_staff.
-- * Transiciones de estado de citas validadas en SQL (no solo en la UI).
-- * Las citas no se borran desde el panel: se cancelan (historial y caja).
--
-- Ver docs/sql-review.md (sección Sprint 3).
-- =============================================================================

-- 1. Activación de acceso ------------------------------------------------------
-- Devuelve el tenant del usuario autenticado. Si aún no está vinculado, busca una
-- ficha activa sin cuenta con el mismo email y la vincula. Exige email confirmado:
-- sin eso, cualquiera podría registrarse con el correo de otra persona.
CREATE OR REPLACE FUNCTION claim_membership()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_member_id UUID;
  v_tenant UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT m.tenant_id INTO v_tenant
  FROM public.tenant_members m
  WHERE m.user_id = v_uid AND m.is_active;
  IF v_tenant IS NOT NULL THEN
    RETURN v_tenant;
  END IF;

  -- Una cuenta = un salón: si ya tiene ficha (aunque esté inactiva) no se vincula otra.
  IF EXISTS (SELECT 1 FROM public.tenant_members m WHERE m.user_id = v_uid) THEN
    RETURN NULL;
  END IF;

  SELECT lower(u.email) INTO v_email
  FROM auth.users u
  WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT m.id, m.tenant_id INTO v_member_id, v_tenant
  FROM public.tenant_members m
  WHERE lower(m.email) = v_email AND m.user_id IS NULL AND m.is_active
    AND m.role IN ('owner', 'staff')
  ORDER BY m.created_at
  LIMIT 1;
  IF v_member_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.tenant_members SET user_id = v_uid WHERE id = v_member_id;
  RETURN v_tenant;
END;
$$;

REVOKE ALL ON FUNCTION claim_membership() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_membership() TO authenticated;

-- 2. tenant_members: columnas que el panel puede escribir -------------------------
-- FIX: con el GRANT del Sprint 1 un owner podía poner cualquier user_id en una
-- ficha de su salón (meter una cuenta ajena a su tenant). Ahora user_id solo lo
-- escribe claim_membership().
REVOKE INSERT, UPDATE ON tenant_members FROM authenticated;
GRANT INSERT (id, tenant_id, full_name, email, phone, role, is_active, commission_rate)
  ON tenant_members TO authenticated;
GRANT UPDATE (full_name, email, phone, role, is_active, commission_rate)
  ON tenant_members TO authenticated;

-- Reglas que RLS no puede expresar. Solo aplican a usuarios del panel
-- (auth.uid() presente); el SQL Editor y el service role (superadmin) no se limitan.
CREATE OR REPLACE FUNCTION enforce_member_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_max INT;
  v_active INT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  -- Nadie se bloquea a sí mismo: no puede borrarse, desactivarse ni cambiar su rol.
  IF TG_OP = 'DELETE' AND OLD.user_id = v_uid THEN
    RAISE EXCEPTION 'CANNOT_EDIT_SELF' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.user_id = v_uid
     AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
    RAISE EXCEPTION 'CANNOT_EDIT_SELF' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- Límite del plan: features.max_staff cuenta a las personas activas que atienden
  -- (owner y staff). Solo se revisa cuando la ficha pasa a contar.
  IF NEW.is_active AND NEW.role IN ('owner', 'staff')
     AND (TG_OP = 'INSERT' OR NOT OLD.is_active OR OLD.role NOT IN ('owner', 'staff')) THEN
    SELECT (t.features ->> 'max_staff')::int INTO v_max
    FROM public.tenants t WHERE t.id = NEW.tenant_id;
    IF v_max IS NOT NULL THEN
      SELECT count(*) INTO v_active
      FROM public.tenant_members m
      WHERE m.tenant_id = NEW.tenant_id AND m.is_active AND m.role IN ('owner', 'staff')
        AND m.id <> NEW.id;
      IF v_active >= v_max THEN
        RAISE EXCEPTION 'MAX_STAFF_REACHED' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION enforce_member_rules() FROM PUBLIC;

CREATE TRIGGER tenant_members_enforce_rules
  BEFORE INSERT OR UPDATE OR DELETE ON tenant_members
  FOR EACH ROW EXECUTE FUNCTION enforce_member_rules();

-- 3. Transiciones de estado de citas ------------------------------------------------
-- Misma tabla que src/lib/admin/status.ts (mantener ambas en sincronía).
CREATE OR REPLACE FUNCTION appointment_transition_allowed(
  p_from appointment_status,
  p_to appointment_status
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_from = p_to OR (p_from, p_to) IN (
    ('pending'::public.appointment_status,     'confirmed'::public.appointment_status),
    ('pending',     'cancelled'),
    ('pending',     'no_show'),
    ('confirmed',   'in_progress'),
    ('confirmed',   'completed'),
    ('confirmed',   'cancelled'),
    ('confirmed',   'no_show'),
    ('in_progress', 'completed'),
    ('in_progress', 'confirmed'),   -- deshacer "iniciar"
    ('completed',   'in_progress'), -- deshacer "terminar"
    ('cancelled',   'pending'),     -- reactivar (la constraint anti-empalmes decide si cabe)
    ('no_show',     'confirmed')    -- deshacer "no vino"
  );
$$;

CREATE OR REPLACE FUNCTION enforce_appointment_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Solo usuarios del panel; book_appointment (anon) ya inserta siempre 'pending'.
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND NOT public.appointment_transition_allowed(OLD.status, NEW.status) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER appointments_enforce_rules
  BEFORE INSERT OR UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION enforce_appointment_rules();

-- Las citas se cancelan, no se borran: conservan el historial del cliente y,
-- desde el Sprint 4, la relación con la caja y las comisiones.
REVOKE DELETE ON appointments FROM authenticated;

-- Búsqueda de clientes por nombre en el panel.
CREATE INDEX IF NOT EXISTS customers_tenant_name_idx ON customers (tenant_id, lower(full_name));
