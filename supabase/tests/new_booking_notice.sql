-- Prueba del Sprint 11 (avisos de cita nueva). Corre en una transacción y se revierte.
BEGIN;
INSERT INTO tenants (id, slug, name, timezone) VALUES
  ('ffffffff-0000-0000-0000-000000000001', 'aviso-a', 'Aviso A', 'America/Mexico_City'),
  ('ffffffff-0000-0000-0000-000000000002', 'aviso-b', 'Aviso B', 'America/Mexico_City');
INSERT INTO tenant_members (id, tenant_id, full_name, email, role, is_active) VALUES
  ('ffffffff-0000-0000-0000-0000000000a1', 'ffffffff-0000-0000-0000-000000000001', 'Dueña A', 'duena@a.com', 'owner', TRUE),
  ('ffffffff-0000-0000-0000-0000000000a2', 'ffffffff-0000-0000-0000-000000000001', 'Luis', 'luis@a.com', 'staff', TRUE),
  ('ffffffff-0000-0000-0000-0000000000a3', 'ffffffff-0000-0000-0000-000000000001', 'Marta', 'marta@a.com', 'staff', TRUE),
  ('ffffffff-0000-0000-0000-0000000000a4', 'ffffffff-0000-0000-0000-000000000001', 'Inactivo', 'off@a.com', 'staff', FALSE),
  ('ffffffff-0000-0000-0000-0000000000b1', 'ffffffff-0000-0000-0000-000000000002', 'Dueño B', 'dueno@b.com', 'owner', TRUE);

DO $$
DECLARE n INT;
BEGIN
  -- Dueño + especialista asignado; no otros especialistas ni otros salones.
  SELECT count(*) INTO n FROM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-0000000000a2');
  ASSERT n = 2, 'esperaba 2 destinatarios, hubo ' || n;
  ASSERT EXISTS (SELECT 1 FROM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-0000000000a2') WHERE email = 'luis@a.com'), 'falta el especialista';
  ASSERT NOT EXISTS (SELECT 1 FROM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-0000000000a2') WHERE email IN ('marta@a.com', 'dueno@b.com')), 'se coló otra persona';
  -- Especialista inactivo: solo el dueño.
  SELECT count(*) INTO n FROM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-0000000000a4');
  ASSERT n = 1, 'inactivo debe dejar solo al dueño';
  -- Un especialista de otro salón no cuenta.
  SELECT count(*) INTO n FROM booking_notice_recipients('ffffffff-0000-0000-0000-000000000002', 'ffffffff-0000-0000-0000-0000000000a2');
  ASSERT n = 1, 'staff ajeno no debe recibir aviso';
END $$;

-- anon y authenticated no pueden llamarla.
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', NULL);
  RAISE EXCEPTION 'anon pudo ejecutar booking_notice_recipients';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM booking_notice_recipients('ffffffff-0000-0000-0000-000000000001', NULL);
  RAISE EXCEPTION 'authenticated pudo ejecutar booking_notice_recipients';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
ROLLBACK;
