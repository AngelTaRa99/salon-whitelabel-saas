-- Datos de demostración para probar el portal de reservas en local.
-- Abre http://salon-demo.localhost:3000 después de aplicar las migraciones y este seed.
-- Idempotente: se puede correr varias veces. NO lo corras en producción.

INSERT INTO tenants (id, slug, name, timezone, whatsapp_phone, brand_colors)
VALUES (
  'd0000000-0000-0000-0000-000000000001', 'salon-demo', 'Salón Demo', 'America/Mexico_City',
  NULL, -- pon aquí el WhatsApp del salón con lada, solo dígitos (ej. 5215512345678)
  '{"primary": "#be185d", "secondary": "#fdf2f8", "accent": "#7c3aed"}'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_members (id, tenant_id, full_name, email, role) VALUES
  ('d0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001', 'Mariana López', 'mariana@demo.test', 'owner'),
  ('d0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-000000000001', 'Carlos Ruiz', 'carlos@demo.test', 'staff')
ON CONFLICT (id) DO NOTHING;

INSERT INTO services (id, tenant_id, name, description, category, duration_minutes, price, buffer_minutes) VALUES
  ('d0000000-0000-0000-0000-0000000000c1', 'd0000000-0000-0000-0000-000000000001', 'Corte de cabello', 'Corte y peinado', 'Cabello', 45, 250, 15),
  ('d0000000-0000-0000-0000-0000000000c2', 'd0000000-0000-0000-0000-000000000001', 'Barba', 'Perfilado y toalla caliente', 'Barbería', 30, 150, 0),
  ('d0000000-0000-0000-0000-0000000000c3', 'd0000000-0000-0000-0000-000000000001', 'Manicure gel', 'Incluye retiro de gel anterior', 'Uñas', 60, 350, 15),
  ('d0000000-0000-0000-0000-0000000000c4', 'd0000000-0000-0000-0000-000000000001', 'Diseño de cejas', NULL, 'Cejas y pestañas', 30, 200, 0)
ON CONFLICT (id) DO NOTHING;

-- Mariana: cabello, uñas y cejas. Carlos: cabello y barba.
INSERT INTO staff_services (tenant_id, staff_id, service_id) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-0000000000c1'),
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-0000000000c3'),
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-0000000000c4'),
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-0000000000c1'),
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-0000000000c2')
ON CONFLICT DO NOTHING;

-- Lunes a sábado. Mariana 10:00-19:00, Carlos 09:00-17:00. Domingo descansan.
INSERT INTO working_hours (tenant_id, staff_id, day_of_week, start_time, end_time)
SELECT 'd0000000-0000-0000-0000-000000000001'::uuid, 'd0000000-0000-0000-0000-0000000000a1'::uuid, d, '10:00'::time, '19:00'::time
FROM generate_series(1, 6) d
UNION ALL
SELECT 'd0000000-0000-0000-0000-000000000001'::uuid, 'd0000000-0000-0000-0000-0000000000a2'::uuid, d, '09:00'::time, '17:00'::time
FROM generate_series(1, 6) d
ON CONFLICT (staff_id, day_of_week) DO NOTHING;
