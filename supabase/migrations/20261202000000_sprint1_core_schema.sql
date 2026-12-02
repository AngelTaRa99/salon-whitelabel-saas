-- =============================================================================
-- Sprint 1: esquema base multi-tenant, RLS y funciones helper
--
-- Basado en el plan técnico, con correcciones de seguridad/integridad.
-- Ver docs/sql-review.md para la lista completa de cambios respecto al plan.
-- Requiere PostgreSQL 15+ (Supabase) por ON DELETE SET NULL (columna).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ENUMS ----------------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('superadmin', 'owner', 'staff');
CREATE TYPE appointment_status AS ENUM (
  'pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'
);
CREATE TYPE subscription_status AS ENUM ('trialing', 'active', 'past_due', 'suspended');
CREATE TYPE cash_movement_type AS ENUM ('income', 'expense');

-- 1. TENANTS -----------------------------------------------------------------
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(63) UNIQUE NOT NULL,
  custom_domain VARCHAR(255) UNIQUE,
  name VARCHAR(255) NOT NULL,
  brand_colors JSONB NOT NULL DEFAULT '{"primary": "#000000", "secondary": "#ffffff", "accent": "#4f46e5"}'::jsonb,
  features JSONB NOT NULL DEFAULT '{"max_staff": 3, "cash_control": true}'::jsonb,
  timezone VARCHAR(50) NOT NULL DEFAULT 'UTC',
  subscription_status subscription_status NOT NULL DEFAULT 'trialing',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- FIX: el slug se usa como subdominio; debe ser un label DNS válido.
  CONSTRAINT tenants_slug_format CHECK (slug ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'),
  -- FIX: evitar que un tenant ocupe subdominios reservados de la plataforma.
  CONSTRAINT tenants_slug_not_reserved CHECK (
    slug NOT IN ('www', 'app', 'admin', 'api', 'superadmin', 'mail', 'static', 'assets')
  ),
  CONSTRAINT tenants_custom_domain_lowercase CHECK (custom_domain = lower(custom_domain)),
  -- FIX: el theme provider inyecta estos valores en CSS; solo se aceptan hex.
  CONSTRAINT tenants_brand_colors_hex CHECK (
    jsonb_typeof(brand_colors) = 'object'
    AND coalesce(brand_colors ->> 'primary', '#000000') ~ '^#[0-9a-fA-F]{6}$'
    AND coalesce(brand_colors ->> 'secondary', '#ffffff') ~ '^#[0-9a-fA-F]{6}$'
    AND coalesce(brand_colors ->> 'accent', '#4f46e5') ~ '^#[0-9a-fA-F]{6}$'
  )
);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER tenants_set_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. TENANT MEMBERS ----------------------------------------------------------
CREATE TABLE tenant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  role user_role NOT NULL DEFAULT 'staff',
  is_active BOOLEAN NOT NULL DEFAULT true,
  commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00
    CHECK (commission_rate BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- FIX: habilita claves foráneas compuestas (id, tenant_id) en tablas hijas.
  CONSTRAINT tenant_members_id_tenant_unique UNIQUE (id, tenant_id)
);

-- FIX: get_auth_tenant_id() usaba LIMIT 1 sin orden; un usuario en varios tenants
-- daba resultados no deterministas. Un usuario pertenece a un solo tenant.
CREATE UNIQUE INDEX tenant_members_user_unique
  ON tenant_members (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX tenant_members_tenant_email_unique
  ON tenant_members (tenant_id, lower(email));
CREATE INDEX tenant_members_tenant_idx ON tenant_members (tenant_id);

-- 3. WORKING HOURS -----------------------------------------------------------
CREATE TABLE working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_working_day BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT unique_staff_day UNIQUE (staff_id, day_of_week),
  -- FIX: faltaba validar el rango horario.
  CONSTRAINT valid_working_range CHECK (end_time > start_time),
  -- FIX: el staff debe pertenecer al mismo tenant.
  CONSTRAINT working_hours_staff_fk FOREIGN KEY (staff_id, tenant_id)
    REFERENCES tenant_members (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX working_hours_tenant_idx ON working_hours (tenant_id);

-- 4. TIME BLOCKS -------------------------------------------------------------
CREATE TABLE time_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  reason VARCHAR(255),
  CONSTRAINT valid_block_range CHECK (end_at > start_at),
  CONSTRAINT time_blocks_staff_fk FOREIGN KEY (staff_id, tenant_id)
    REFERENCES tenant_members (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX time_blocks_tenant_staff_idx ON time_blocks (tenant_id, staff_id, start_at);

-- 5. SERVICES ----------------------------------------------------------------
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  buffer_minutes INT NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT services_id_tenant_unique UNIQUE (id, tenant_id)
);
CREATE INDEX services_tenant_idx ON services (tenant_id);

-- 6. STAFF SERVICES ----------------------------------------------------------
-- FIX: el plan no incluía tenant_id, lo que impedía aislar la tabla con RLS y
-- permitía vincular staff de un tenant con servicios de otro.
CREATE TABLE staff_services (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL,
  service_id UUID NOT NULL,
  PRIMARY KEY (staff_id, service_id),
  CONSTRAINT staff_services_staff_fk FOREIGN KEY (staff_id, tenant_id)
    REFERENCES tenant_members (id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT staff_services_service_fk FOREIGN KEY (service_id, tenant_id)
    REFERENCES services (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX staff_services_tenant_idx ON staff_services (tenant_id);

-- 7. CUSTOMERS ---------------------------------------------------------------
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customers_id_tenant_unique UNIQUE (id, tenant_id)
);
CREATE INDEX customers_tenant_phone_idx ON customers (tenant_id, phone);

-- 8. APPOINTMENTS ------------------------------------------------------------
CREATE TABLE appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id UUID NOT NULL,
  staff_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  status appointment_status NOT NULL DEFAULT 'pending',
  total_price NUMERIC(10,2) NOT NULL CHECK (total_price >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT appointments_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT valid_appointment_range CHECK (end_at > start_at),
  -- FIX: servicio, staff y cliente deben pertenecer al mismo tenant que la cita.
  CONSTRAINT appointments_service_fk FOREIGN KEY (service_id, tenant_id)
    REFERENCES services (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT appointments_staff_fk FOREIGN KEY (staff_id, tenant_id)
    REFERENCES tenant_members (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT appointments_customer_fk FOREIGN KEY (customer_id, tenant_id)
    REFERENCES customers (id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT prevent_staff_overbooking EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  ) WHERE (status NOT IN ('cancelled', 'no_show'))
);
CREATE INDEX appointments_tenant_start_idx ON appointments (tenant_id, start_at);
CREATE INDEX appointments_staff_start_idx ON appointments (staff_id, start_at);

-- 9. CASH MOVEMENTS ----------------------------------------------------------
CREATE TABLE cash_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id UUID,
  performed_by UUID NOT NULL,
  type cash_movement_type NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  concept VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cash_movements_appointment_fk FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments (id, tenant_id) ON DELETE SET NULL (appointment_id),
  CONSTRAINT cash_movements_member_fk FOREIGN KEY (performed_by, tenant_id)
    REFERENCES tenant_members (id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX cash_movements_tenant_created_idx ON cash_movements (tenant_id, created_at);

-- =============================================================================
-- FUNCIONES HELPER
-- Todas SECURITY DEFINER con search_path vacío (evita secuestro de search_path)
-- y EXECUTE revocado a PUBLIC.
-- =============================================================================

-- tenant_id del usuario autenticado (solo si su membresía está activa).
CREATE OR REPLACE FUNCTION get_auth_tenant_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT tenant_id
  FROM public.tenant_members
  WHERE user_id = (SELECT auth.uid()) AND is_active
  LIMIT 1;
$$;

-- Rol del usuario autenticado dentro de su tenant.
CREATE OR REPLACE FUNCTION get_auth_role()
RETURNS user_role
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT role
  FROM public.tenant_members
  WHERE user_id = (SELECT auth.uid()) AND is_active
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(public.get_auth_role() = 'superadmin', false);
$$;

-- ¿El tenant acepta reservas públicas? (no suspendido)
CREATE OR REPLACE FUNCTION tenant_is_bookable(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tenants
    WHERE id = p_tenant_id AND subscription_status <> 'suspended'
  );
$$;

REVOKE ALL ON FUNCTION get_auth_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION get_auth_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION is_superadmin() FROM PUBLIC;
REVOKE ALL ON FUNCTION tenant_is_bookable(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_auth_tenant_id() TO authenticated;
GRANT EXECUTE ON FUNCTION get_auth_role() TO authenticated;
GRANT EXECUTE ON FUNCTION is_superadmin() TO authenticated;
GRANT EXECUTE ON FUNCTION tenant_is_bookable(UUID) TO anon, authenticated;

-- =============================================================================
-- FUNCIONES / VISTAS PÚBLICAS (superficie mínima para anon)
-- =============================================================================

-- Resolución de tenant para el proxy (middleware). Devuelve solo datos de
-- branding; NO expone features ni estado de suscripción interno.
-- FIX: sin esto, con RLS activo y sin política, anon no podía resolver el tenant.
CREATE OR REPLACE FUNCTION resolve_tenant(p_slug TEXT DEFAULT NULL, p_domain TEXT DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  slug VARCHAR,
  name VARCHAR,
  brand_colors JSONB,
  timezone VARCHAR,
  is_suspended BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT t.id, t.slug, t.name, t.brand_colors, t.timezone,
         (t.subscription_status = 'suspended')
  FROM public.tenants t
  WHERE (p_domain IS NOT NULL AND t.custom_domain = lower(p_domain))
     OR (p_domain IS NULL AND p_slug IS NOT NULL AND t.slug = lower(p_slug))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION resolve_tenant(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_tenant(TEXT, TEXT) TO anon, authenticated;

-- FIX: el plan hacía SELECT público sobre tenant_members completo, exponiendo
-- email, teléfono, commission_rate y user_id. Se expone una vista con columnas
-- mínimas. La vista corre con los privilegios del dueño (bypass de RLS) a propósito.
CREATE VIEW public_staff AS
  SELECT m.id, m.tenant_id, m.full_name
  FROM tenant_members m
  WHERE m.is_active
    AND m.role IN ('owner', 'staff')
    AND tenant_is_bookable(m.tenant_id);

REVOKE ALL ON public_staff FROM PUBLIC;
GRANT SELECT ON public_staff TO anon, authenticated;

-- FIX: time_blocks tenía SELECT público (USING true), filtrando motivos privados
-- (ej. "cita médica") de todos los tenants. Para calcular disponibilidad se expone
-- solo el rango ocupado, sin motivo ni cliente, y con ventana máxima de 31 días.
CREATE OR REPLACE FUNCTION public_busy_intervals(
  p_tenant_id UUID,
  p_staff_id UUID,
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ
)
RETURNS TABLE (staff_id UUID, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT a.staff_id, a.start_at, a.end_at
  FROM public.appointments a
  WHERE public.tenant_is_bookable(p_tenant_id)
    AND a.tenant_id = p_tenant_id
    AND (p_staff_id IS NULL OR a.staff_id = p_staff_id)
    AND a.status NOT IN ('cancelled', 'no_show')
    AND a.start_at < least(p_to, p_from + interval '31 days')
    AND a.end_at > p_from
  UNION ALL
  SELECT b.staff_id, b.start_at, b.end_at
  FROM public.time_blocks b
  WHERE public.tenant_is_bookable(p_tenant_id)
    AND b.tenant_id = p_tenant_id
    AND (p_staff_id IS NULL OR b.staff_id = p_staff_id)
    AND b.start_at < least(p_to, p_from + interval '31 days')
    AND b.end_at > p_from;
$$;

REVOKE ALL ON FUNCTION public_busy_intervals(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_busy_intervals(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ)
  TO anon, authenticated;

-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_movements ENABLE ROW LEVEL SECURITY;

-- Privilegios de tabla: nada por defecto para anon; authenticated solo lo necesario.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT ON services, working_hours, staff_services TO anon;
GRANT SELECT ON tenants, tenant_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON tenant_members, working_hours, time_blocks, services, staff_services,
     customers, appointments, cash_movements
  TO authenticated;
-- FIX: un owner podía hacer UPDATE tenants SET subscription_status='active' o
-- cambiar features.max_staff. Solo se permiten columnas de branding; el resto
-- (features, estado, slug, dominio) lo cambia superadmin con service role.
GRANT UPDATE (name, brand_colors, timezone) ON tenants TO authenticated;
-- Re-aplicar la vista pública (REVOKE ALL ON ALL TABLES la incluye).
GRANT SELECT ON public_staff TO anon, authenticated;

-- ---- Lectura pública (portal de reservas anónimo) ---------------------------
CREATE POLICY "Public read active services" ON services
  FOR SELECT TO anon
  USING (is_active AND tenant_is_bookable(tenant_id));

CREATE POLICY "Public read working hours" ON working_hours
  FOR SELECT TO anon
  USING (is_working_day AND tenant_is_bookable(tenant_id));

CREATE POLICY "Public read staff services" ON staff_services
  FOR SELECT TO anon
  USING (tenant_is_bookable(tenant_id));

-- FIX: se eliminaron "Public Insert Customers" (WITH CHECK true) y
-- "Public Insert Appointments": permitían a anon crear clientes/citas en CUALQUIER
-- tenant, fijar total_price arbitrario y spamear. La reserva pública se hará en
-- Sprint 2 mediante una función/Server Action que valida servicio, precio, slot y
-- rate-limit del lado servidor.

-- ---- Tenants ----------------------------------------------------------------
CREATE POLICY "Members read own tenant" ON tenants
  FOR SELECT TO authenticated
  USING (id = get_auth_tenant_id() OR is_superadmin());

CREATE POLICY "Owner updates own tenant branding" ON tenants
  FOR UPDATE TO authenticated
  USING (id = get_auth_tenant_id() AND get_auth_role() = 'owner')
  WITH CHECK (id = get_auth_tenant_id());

-- ---- Tenant members ---------------------------------------------------------
-- FIX: el plan no definía ninguna política de administración para tenant_members.
CREATE POLICY "Members read own tenant members" ON tenant_members
  FOR SELECT TO authenticated
  USING (tenant_id = get_auth_tenant_id() OR is_superadmin());

-- FIX: sin el WITH CHECK un owner podría crearse/ascender a 'superadmin'.
CREATE POLICY "Owner manages members" ON tenant_members
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner' AND role <> 'superadmin')
  WITH CHECK (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner' AND role <> 'superadmin');

-- ---- Catálogos (solo owner escribe; todo el tenant lee) ---------------------
CREATE POLICY "Tenant reads services" ON services
  FOR SELECT TO authenticated USING (tenant_id = get_auth_tenant_id());
CREATE POLICY "Owner writes services" ON services
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner')
  WITH CHECK (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner');

CREATE POLICY "Tenant reads staff services" ON staff_services
  FOR SELECT TO authenticated USING (tenant_id = get_auth_tenant_id());
CREATE POLICY "Owner writes staff services" ON staff_services
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner')
  WITH CHECK (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner');

CREATE POLICY "Tenant reads working hours" ON working_hours
  FOR SELECT TO authenticated USING (tenant_id = get_auth_tenant_id());
CREATE POLICY "Owner writes working hours" ON working_hours
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner')
  WITH CHECK (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner');

CREATE POLICY "Tenant manages time blocks" ON time_blocks
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id())
  WITH CHECK (tenant_id = get_auth_tenant_id());

-- ---- Operación diaria (owner y staff) ---------------------------------------
-- FIX: las políticas del plan no tenían WITH CHECK explícito; se agrega para
-- evitar mover filas a otro tenant vía UPDATE de tenant_id.
CREATE POLICY "Tenant manages customers" ON customers
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id())
  WITH CHECK (tenant_id = get_auth_tenant_id());

CREATE POLICY "Tenant manages appointments" ON appointments
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id())
  WITH CHECK (tenant_id = get_auth_tenant_id());

-- ---- Caja -------------------------------------------------------------------
-- FIX: el plan permitía a cualquier staff leer/editar toda la caja. Se restringe
-- al owner (ajustable si se quiere que staff registre sus propios movimientos).
CREATE POLICY "Owner manages cash movements" ON cash_movements
  FOR ALL TO authenticated
  USING (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner')
  WITH CHECK (tenant_id = get_auth_tenant_id() AND get_auth_role() = 'owner');
