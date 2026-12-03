# Salon White-label SaaS

Plataforma multi-tenant de marca blanca para reservas en salones, estéticas y barberías.
Next.js (App Router) · TypeScript estricto · Tailwind · shadcn/ui · Supabase.

## Inicio rápido

```bash
npm install
cp .env.example .env.local   # completa las credenciales de Supabase
npm run dev
```

Scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Base de datos

Aplica las migraciones **en orden** en tu proyecto de Supabase (SQL Editor o `supabase db push`):

1. `supabase/migrations/20261202000000_sprint1_core_schema.sql`
2. `supabase/migrations/20261203000000_sprint2_public_booking.sql`

Para probar el portal, corre también `supabase/seed.sql` (crea `salon-demo` con 2 especialistas, 4 servicios y horarios).

Detalles y cambios respecto al plan: [docs/sql-review.md](docs/sql-review.md).
Pruebas SQL (corren en una transacción y se revierten): `supabase/tests/rls_isolation.sql` y `supabase/tests/public_booking.sql`.

## Portal público de reservas (Sprint 2)

`http://salon-demo.localhost:3000` muestra el flujo móvil de 4 pasos: servicio (filtrable por categoría) → especialista o "Cualquiera disponible" → fecha y hora → datos y confirmación, con botón a WhatsApp (`wa.me`) si el salón tiene `tenants.whatsapp_phone`.

- `src/lib/booking/slots.ts`: `calculateAvailableSlots()` (sección 6 del plan), función pura con pruebas.
- `src/lib/booking/actions.ts`: Server Actions `fetchSlots` y `createBooking`. El tenant sale del header del proxy, nunca del cliente.
- `book_appointment()` en SQL: única vía para que un visitante anónimo cree una cita. Valida servicio, staff, horario, bloqueos y límites; el precio sale del servicio.

## Multi-tenant

`src/proxy.ts` lee el Host, resuelve el tenant (`resolve_tenant` en SQL) y reescribe a `/_sites/[tenant_slug]`:

- `salon-demo.<ROOT_DOMAIN>` → tenant por slug
- `www.minegocio.mx` → tenant por `custom_domain`
- dominio raíz y subdominios reservados (`www`, `admin`, `api`…) → plataforma

En local, con `NEXT_PUBLIC_ROOT_DOMAIN=localhost:3000`, abre `http://salon-demo.localhost:3000`.
El tema (`--primary-color`, `--secondary-color`, `--accent-color`) se inyecta desde `tenants.brand_colors` en `TenantThemeProvider`.
