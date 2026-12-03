-- Sprint 7: agenda en tiempo real (Supabase Realtime, postgres_changes sobre appointments).
-- Idempotente: se puede correr más de una vez.

-- 1) Publicar la tabla en supabase_realtime (solo si existe la publicación, p. ej. no en el stub local).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'appointments'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
  END IF;
END $$;

-- 2) Que los eventos UPDATE traigan la fila anterior completa (para distinguir
--    "pendiente -> confirmada" de otros cambios y mostrar el aviso correcto).
ALTER TABLE public.appointments REPLICA IDENTITY FULL;

-- La seguridad no cambia: Realtime evalúa las políticas RLS de appointments
-- ("Tenant manages appointments") con el JWT de cada suscriptor, así que un salón
-- nunca recibe eventos de otro. Ver supabase/tests/realtime.sql.
