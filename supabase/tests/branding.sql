-- Prueba del Sprint 5 (marca: logo y colores). Corre en una transacción y se revierte.
-- Falla (RAISE EXCEPTION) si alguna regla de seguridad se rompe. Requiere el esquema
-- storage de Supabase (o un stub con storage.buckets, storage.objects y storage.foldername).
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.com', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'staff@a.com', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'super@x.com', now());
INSERT INTO tenants (id, slug, name) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'salon-a', 'Salon A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'salon-b', 'Salon B'),
  ('eeeeeeee-0000-0000-0000-000000000001', 'plataforma', 'Plataforma');
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Owner A', 'owner@a.com', 'owner'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'Staff A', 'staff@a.com', 'staff'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Owner B', 'owner@b.com', 'owner'),
  ('eeeeeeee-0000-0000-0000-0000000000e1', 'eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'Super', 'super@x.com', 'superadmin');
-- Un logo ya existente del salón B (insertado sin RLS, como lo haría Storage).
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('branding', 'bbbbbbbb-0000-0000-0000-000000000001/logo-bbbbbbbbbbbbbbbb.webp');

DO $$
DECLARE
  a CONSTANT TEXT := 'aaaaaaaa-0000-0000-0000-000000000001';
  b CONSTANT TEXT := 'bbbbbbbb-0000-0000-0000-000000000001';
  n INT;
  v TEXT;
  r RECORD;
BEGIN
  -- 0. Configuración del bucket: público, 256 KB y solo WebP.
  SELECT * INTO r FROM storage.buckets WHERE id = 'branding';
  IF r.public IS NOT TRUE OR r.file_size_limit <> 262144 OR r.allowed_mime_types IS DISTINCT FROM ARRAY['image/webp'] THEN
    RAISE EXCEPTION 'FALLO: bucket branding mal configurado';
  END IF;

  -- 1. Formato de logo_path (CHECK): solo "<id del salón>/logo-<16 hex>.webp".
  FOREACH v IN ARRAY ARRAY[
    b || '/logo-0123456789abcdef.webp',                 -- carpeta de otro salón
    a || '/../' || b || '/logo-0123456789abcdef.webp',  -- recorrido de directorios
    '../' || a || '/logo-0123456789abcdef.webp',
    a || '/logo-0123456789abcdef.svg',                  -- extensión no permitida
    a || '/logo-0123456789abcdef.webp.php',
    a || '/logo-0123456789abcdef.php.webp',
    a || '/sub/logo-0123456789abcdef.webp',
    a || '/logo-0123456789ABCDEF.webp',
    a || '/logo-corto.webp',
    'https://evil.test/logo.webp'
  ] LOOP
    BEGIN
      UPDATE tenants SET logo_path = v WHERE id = a::uuid;
      RAISE EXCEPTION 'FALLO: aceptó logo_path inválido %', v;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  UPDATE tenants SET logo_path = a || '/logo-0123456789abcdef.webp' WHERE id = a::uuid;
  UPDATE tenants SET logo_path = NULL WHERE id = a::uuid;

  SET LOCAL ROLE authenticated;

  -- 2. El dueño edita colores y logo de SU salón...
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  UPDATE tenants SET brand_colors = '{"primary":"#be185d","secondary":"#fdf2f8","accent":"#7c3aed"}',
                     logo_path = a || '/logo-0123456789abcdef.webp'
  WHERE id = a::uuid;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: el dueño no pudo editar su marca'; END IF;
  -- ...no pone colores que no sean hex (inyección de CSS)...
  BEGIN
    UPDATE tenants SET brand_colors = '{"primary":"red;}body{display:none","secondary":"#ffffff","accent":"#4f46e5"}' WHERE id = a::uuid;
    RAISE EXCEPTION 'FALLO: aceptó un color que no es hex';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- ...ni toca la marca de otro salón.
  UPDATE tenants SET logo_path = b || '/logo-0123456789abcdef.webp', brand_colors = '{"primary":"#000000"}' WHERE id = b::uuid;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: el dueño editó la marca de otro salón'; END IF;

  -- 3. Staff no edita la marca.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a2', true);
  UPDATE tenants SET logo_path = NULL WHERE id = a::uuid;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: staff editó la marca'; END IF;

  -- 4. Storage: staff no sube.
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-1111111111111111.webp');
    RAISE EXCEPTION 'FALLO: staff subió un logo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 5. Storage: el dueño sube SOLO en su carpeta y con nombre estricto.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-1111111111111111.webp');
  FOREACH v IN ARRAY ARRAY[
    b || '/logo-2222222222222222.webp',                 -- carpeta de otro salón
    a || '/../' || b || '/logo-2222222222222222.webp',  -- recorrido de directorios
    a || '/logo-2222222222222222.svg',                  -- SVG (XSS)
    a || '/logo-2222222222222222.html',
    a || '/logo-2222222222222222.webp.php',
    a || '/mi-logo.webp',                               -- nombre elegido por el usuario
    a || '/sub/logo-2222222222222222.webp',
    'logo-2222222222222222.webp',                       -- sin carpeta
    a || '/'                                            -- sin nombre
  ] LOOP
    BEGIN
      INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', v);
      RAISE EXCEPTION 'FALLO: el dueño subió una ruta no permitida: %', v;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  -- Otro bucket: las políticas de branding no aplican.
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('otro', a || '/logo-2222222222222222.webp');
    RAISE EXCEPTION 'FALLO: subió a otro bucket';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN NULL;
  END;

  -- 6. Los logos son inmutables (sin UPDATE) y solo el dueño del salón borra los suyos.
  UPDATE storage.objects SET name = a || '/logo-3333333333333333.webp' WHERE name = a || '/logo-1111111111111111.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: se pudo renombrar/reemplazar un logo'; END IF;
  DELETE FROM storage.objects WHERE name = b || '/logo-bbbbbbbbbbbbbbbb.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FALLO: el dueño borró el logo de otro salón'; END IF;
  DELETE FROM storage.objects WHERE name = a || '/logo-1111111111111111.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: el dueño no pudo borrar su logo'; END IF;

  -- 7. Dueño de otro salón: no sube a esta carpeta.
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000b1', true);
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-4444444444444444.webp');
    RAISE EXCEPTION 'FALLO: dueño de B subió a la carpeta de A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 8. Visitante anónimo: no escribe nada en Storage.
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-5555555555555555.webp');
    RAISE EXCEPTION 'FALLO: anon subió un logo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- ...pero sí resuelve el salón y ve su logo para pintar el portal.
  SELECT count(*) INTO n FROM resolve_tenant('salon-a') WHERE logo_path = a || '/logo-0123456789abcdef.webp';
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: resolve_tenant no devuelve logo_path'; END IF;

  -- 9. superadmin_set_branding: solo superadmin.
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000a1', true);
  BEGIN
    PERFORM superadmin_set_branding(a::uuid, '{"primary":"#000000","secondary":"#ffffff","accent":"#4f46e5"}', false, NULL);
    RAISE EXCEPTION 'FALLO: un dueño usó superadmin_set_branding';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'NOT_SUPERADMIN' THEN RAISE; END IF;
  END;

  PERFORM set_config('request.uid', '00000000-0000-0000-0000-0000000000e1', true);
  -- Superadmin: cambia colores sin tocar el logo...
  PERFORM superadmin_set_branding(a::uuid, '{"primary":"#111827","secondary":"#f3f4f6","accent":"#b45309"}', false, NULL);
  SELECT count(*) INTO n FROM tenants WHERE id = a::uuid AND brand_colors ->> 'primary' = '#111827'
    AND logo_path = a || '/logo-0123456789abcdef.webp';
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: superadmin_set_branding(false) tocó el logo o no guardó colores'; END IF;
  -- ...cambia el logo, lo quita, y las validaciones siguen aplicando.
  PERFORM superadmin_set_branding(a::uuid, '{"primary":"#111827","secondary":"#f3f4f6","accent":"#b45309"}', true, a || '/logo-9999999999999999.webp');
  SELECT count(*) INTO n FROM tenants WHERE id = a::uuid AND logo_path = a || '/logo-9999999999999999.webp';
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: superadmin no pudo cambiar el logo'; END IF;
  PERFORM superadmin_set_branding(a::uuid, '{"primary":"#111827","secondary":"#f3f4f6","accent":"#b45309"}', true, NULL);
  SELECT count(*) INTO n FROM tenants WHERE id = a::uuid AND logo_path IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'FALLO: superadmin no pudo quitar el logo'; END IF;
  BEGIN
    PERFORM superadmin_set_branding(a::uuid, '{"primary":"url(x)","secondary":"#ffffff","accent":"#4f46e5"}', false, NULL);
    RAISE EXCEPTION 'FALLO: superadmin guardó un color inválido';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM superadmin_set_branding(a::uuid, '{"primary":"#000000","secondary":"#ffffff","accent":"#4f46e5"}', true, b || '/logo-0123456789abcdef.webp');
    RAISE EXCEPTION 'FALLO: superadmin asignó el logo de otro salón';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM superadmin_set_branding('cccccccc-0000-0000-0000-000000000001', '{"primary":"#000000","secondary":"#ffffff","accent":"#4f46e5"}', false, NULL);
    RAISE EXCEPTION 'FALLO: aceptó un salón inexistente';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'TENANT_NOT_FOUND' THEN RAISE; END IF;
  END;

  -- 10. Superadmin sube en la carpeta de cualquier salón (pero con el mismo nombre estricto).
  INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-6666666666666666.webp');
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('branding', a || '/logo-6666666666666666.svg');
    RAISE EXCEPTION 'FALLO: superadmin subió un SVG';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RAISE NOTICE 'Marca OK';
END $$;
ROLLBACK;
