-- =============================================================================
-- Sprint 5: marca del salón (logo y colores)
--
-- * tenants.logo_path: ruta del logo en el bucket "branding". Solo se acepta la forma
--   "<id del salón>/logo-<16 hex>.webp" (el nombre lo genera el servidor, nunca el
--   usuario), así que no hay rutas arbitrarias ni "../".
-- * Bucket público "branding": máx. 256 KB por archivo y solo image/webp. La app
--   re-codifica toda imagen a WebP antes de subirla (ver src/lib/branding/image.ts).
-- * Políticas de Storage: el dueño escribe SOLO en la carpeta de su salón; el
--   superadmin en cualquiera. Staff y visitantes no suben nada.
-- * superadmin_set_branding(): el superadmin edita colores y logo sin service role.
-- * resolve_tenant() devuelve logo_path para el portal.
--
-- Ver docs/sql-review.md (sección Sprint 5).
-- =============================================================================

-- 1. Columna del logo ------------------------------------------------------------
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS logo_path TEXT;

ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_logo_path_format;
ALTER TABLE tenants ADD CONSTRAINT tenants_logo_path_format CHECK (
  logo_path IS NULL
  OR logo_path ~ ('^' || id::text || '/logo-[0-9a-f]{16}\.webp$')
);

-- El dueño ya podía editar nombre, colores y zona horaria; ahora también el logo.
GRANT UPDATE (logo_path) ON tenants TO authenticated;

-- 2. resolve_tenant devuelve logo_path ---------------------------------------------
DROP FUNCTION resolve_tenant(TEXT, TEXT);

CREATE FUNCTION resolve_tenant(p_slug TEXT DEFAULT NULL, p_domain TEXT DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  slug VARCHAR,
  name VARCHAR,
  brand_colors JSONB,
  timezone VARCHAR,
  is_suspended BOOLEAN,
  whatsapp_phone VARCHAR,
  logo_path TEXT
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT t.id, t.slug, t.name, t.brand_colors, t.timezone,
         (t.subscription_status = 'suspended'), t.whatsapp_phone, t.logo_path
  FROM public.tenants t
  WHERE (p_domain IS NOT NULL AND t.custom_domain = lower(p_domain))
     OR (p_domain IS NULL AND p_slug IS NOT NULL AND t.slug = lower(p_slug))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION resolve_tenant(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_tenant(TEXT, TEXT) TO anon, authenticated;

-- 3. Superadmin: colores y logo ------------------------------------------------------
-- p_change_logo = false deja el logo como está; true lo reemplaza (NULL = quitarlo).
CREATE OR REPLACE FUNCTION superadmin_set_branding(
  p_id UUID,
  p_brand_colors JSONB,
  p_change_logo BOOLEAN,
  p_logo_path TEXT
)
RETURNS VOID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.superadmin_guard();
  -- Los CHECK de tenants (colores hex y formato de logo_path) validan el resto.
  UPDATE public.tenants t
  SET brand_colors = p_brand_colors,
      logo_path = CASE WHEN p_change_logo THEN p_logo_path ELSE t.logo_path END
  WHERE t.id = p_id AND t.slug <> 'plataforma';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TENANT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION superadmin_set_branding(UUID, JSONB, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION superadmin_set_branding(UUID, JSONB, BOOLEAN, TEXT) TO authenticated;

-- 4. Bucket y políticas de Storage ----------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('branding', 'branding', true, 262144, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = true, file_size_limit = 262144, allowed_mime_types = ARRAY['image/webp'];

-- Lectura pública: el bucket es público (se sirve por URL sin política). Esta política
-- solo permite al dueño ver su propia carpeta, que Storage necesita para poder borrar.
DROP POLICY IF EXISTS "Branding: read own folder" ON storage.objects;
CREATE POLICY "Branding: read own folder" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'branding'
    AND (public.is_superadmin()
         OR (storage.foldername(name))[1] = public.get_auth_tenant_id()::text)
  );

DROP POLICY IF EXISTS "Branding: owner uploads own logo" ON storage.objects;
CREATE POLICY "Branding: owner uploads own logo" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'branding'
    -- Nombre estricto: <uuid>/logo-<16 hex>.webp (sin subcarpetas ni extensiones dobles).
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logo-[0-9a-f]{16}\.webp$'
    AND (public.is_superadmin()
         OR (public.get_auth_role() = 'owner'
             AND (storage.foldername(name))[1] = public.get_auth_tenant_id()::text))
  );

DROP POLICY IF EXISTS "Branding: owner deletes own logo" ON storage.objects;
CREATE POLICY "Branding: owner deletes own logo" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'branding'
    AND (public.is_superadmin()
         OR (public.get_auth_role() = 'owner'
             AND (storage.foldername(name))[1] = public.get_auth_tenant_id()::text))
  );
-- Sin política de UPDATE: los logos son inmutables (cada cambio es un archivo nuevo).
