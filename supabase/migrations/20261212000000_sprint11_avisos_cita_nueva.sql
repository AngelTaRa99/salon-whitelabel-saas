-- Sprint 11: avisos de cita nueva por correo al dueño y al especialista asignado.
-- Solo agrega una función de lectura para service_role (la usa la app tras una reserva).
-- No cambia tablas ni datos. Pégala en el SQL Editor de Supabase y ejecútala una vez.

CREATE OR REPLACE FUNCTION booking_notice_recipients(p_tenant_id UUID, p_staff_id UUID)
RETURNS TABLE (email TEXT, full_name TEXT, role TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.email::text, m.full_name::text, m.role::text
  FROM public.tenant_members m
  WHERE m.tenant_id = p_tenant_id
    AND m.is_active
    AND m.role IN ('owner', 'staff')
    AND (m.role = 'owner' OR m.id = p_staff_id)
$$;

REVOKE ALL ON FUNCTION booking_notice_recipients(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION booking_notice_recipients(UUID, UUID) TO service_role;
