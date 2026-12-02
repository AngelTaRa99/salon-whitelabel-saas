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

Aplica `supabase/migrations/*.sql` en tu proyecto de Supabase (SQL Editor o `supabase db push`).
Detalles y cambios respecto al plan: [docs/sql-review.md](docs/sql-review.md).
Prueba de aislamiento RLS: `supabase/tests/rls_isolation.sql`.

## Multi-tenant

`src/proxy.ts` lee el Host, resuelve el tenant (`resolve_tenant` en SQL) y reescribe a `/_sites/[tenant_slug]`:

- `salon-demo.<ROOT_DOMAIN>` → tenant por slug
- `www.minegocio.mx` → tenant por `custom_domain`
- dominio raíz y subdominios reservados (`www`, `admin`, `api`…) → plataforma

En local, con `NEXT_PUBLIC_ROOT_DOMAIN=localhost:3000`, abre `http://salon-demo.localhost:3000`.
El tema (`--primary-color`, `--secondary-color`, `--accent-color`) se inyecta desde `tenants.brand_colors` en `TenantThemeProvider`.
