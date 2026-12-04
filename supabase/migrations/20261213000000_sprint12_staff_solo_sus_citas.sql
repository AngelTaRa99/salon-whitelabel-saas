-- Sprint 12: el staff solo modifica sus propias citas; el dueño, todas.
-- El staff sigue VIENDO la agenda de todo el salón (solo lectura en citas ajenas).
-- No cambia datos ni tablas: reemplaza la política de citas, agrega una función y
-- ajusta dos funciones existentes. Pégala en el SQL Editor de Supabase y ejecútala una vez.

-- Id de la ficha (tenant_members.id) del usuario autenticado.
CREATE OR REPLACE FUNCTION get_auth_member_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT id
  FROM public.tenant_members
  WHERE user_id = (SELECT auth.uid()) AND is_active
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION get_auth_member_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_auth_member_id() TO authenticated;

-- Citas: leer todo el salón; escribir solo el dueño o el especialista asignado.
-- (DELETE ya estaba revocado a authenticated desde el Sprint 3.)
DROP POLICY IF EXISTS "Tenant manages appointments" ON appointments;
DROP POLICY IF EXISTS "Tenant reads appointments" ON appointments;
DROP POLICY IF EXISTS "Owner or assigned staff inserts appointments" ON appointments;
DROP POLICY IF EXISTS "Owner or assigned staff updates appointments" ON appointments;

CREATE POLICY "Tenant reads appointments" ON appointments
  FOR SELECT TO authenticated
  USING (tenant_id = get_auth_tenant_id());

CREATE POLICY "Owner or assigned staff inserts appointments" ON appointments
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = get_auth_tenant_id()
    AND (get_auth_role() = 'owner' OR staff_id = get_auth_member_id())
  );

CREATE POLICY "Owner or assigned staff updates appointments" ON appointments
  FOR UPDATE TO authenticated
  USING (
    tenant_id = get_auth_tenant_id()
    AND (get_auth_role() = 'owner' OR staff_id = get_auth_member_id())
  )
  WITH CHECK (
    tenant_id = get_auth_tenant_id()
    AND (get_auth_role() = 'owner' OR staff_id = get_auth_member_id())
  );

-- Enlaces de confirmación y de gestión para WhatsApp: mismo criterio (dueño o especialista asignado).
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
  WHERE a.id = p_appointment_id AND a.tenant_id = v_tenant
    AND (public.get_auth_role() = 'owner' OR a.staff_id = public.get_auth_member_id());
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

CREATE OR REPLACE FUNCTION issue_manage_token(p_appointment_id UUID, p_token_hash TEXT)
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
  WHERE a.id = p_appointment_id AND a.tenant_id = v_tenant
    AND (public.get_auth_role() = 'owner' OR a.staff_id = public.get_auth_member_id());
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
