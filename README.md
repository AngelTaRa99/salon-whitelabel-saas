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
3. `supabase/migrations/20261204000000_sprint3_admin.sql`
4. `supabase/migrations/20261205000000_sprint4_cash_superadmin.sql`
5. `supabase/migrations/20261206000000_sprint5_branding.sql` (logo, bucket `branding` y políticas de Storage)
6. `supabase/migrations/20261207000000_sprint6_confirmacion_cliente.sql` (confirmación de la cita por enlace)
7. `supabase/migrations/20261208000000_sprint7_agenda_realtime.sql` (agenda en vivo: publica `appointments` en Realtime)
8. `supabase/migrations/20261209000000_sprint8_legal_consentimiento.sql` (aviso de privacidad, términos y consentimiento al reservar). **Aplícala antes de desplegar este código:** la reserva ahora exige `p_legal_version` y el panel lee columnas nuevas.
9. `supabase/migrations/20261210000000_sprint9_gestion_cita_cliente.sql` (el cliente cancela o reprograma su cita con un enlace; plazo de cancelación por salón, 12 h por defecto)
10. `supabase/migrations/20261211000000_sprint10_recordatorios.sql` (recordatorios por correo ~24 h antes de la cita). Después de aplicarla, sigue `docs/recordatorios.md` (Resend, variables y pg_cron); sin eso no se envía nada.

Para probar el portal, corre también `supabase/seed.sql` (crea `salon-demo` con 2 especialistas, 4 servicios y horarios).

Detalles y cambios respecto al plan: [docs/sql-review.md](docs/sql-review.md).
Pruebas SQL (corren en una transacción y se revierten): `supabase/tests/rls_isolation.sql`, `supabase/tests/public_booking.sql` y `supabase/tests/admin_operations.sql` `supabase/tests/cash_superadmin.sql`, `supabase/tests/branding.sql` `supabase/tests/confirmation.sql` y `supabase/tests/realtime.sql`. Para correrlas en un PostgreSQL local usa `supabase/tests/supabase_stub.sql`.

## Portal público de reservas (Sprint 2)

`http://salon-demo.localhost:3000` muestra el flujo móvil de 4 pasos: servicio (filtrable por categoría) → especialista o "Cualquiera disponible" → fecha y hora → datos y confirmación, con botón a WhatsApp (`wa.me`) si el salón tiene `tenants.whatsapp_phone`.

- `src/lib/booking/slots.ts`: `calculateAvailableSlots()` (sección 6 del plan), función pura con pruebas.
- `src/lib/booking/actions.ts`: Server Actions `fetchSlots` y `createBooking`. El tenant sale del header del proxy, nunca del cliente.
- `book_appointment()` en SQL: única vía para que un visitante anónimo cree una cita. Valida servicio, staff, horario, bloqueos y límites; el precio sale del servicio.

## Panel de administración (Sprint 3)

`http://salon-demo.localhost:3000/admin` (o `https://<tu-proyecto>.vercel.app/s/salon-demo/admin`).

- **Acceso**: email y contraseña de Supabase Auth. La cuenta se vincula sola con su ficha de `tenant_members` por email confirmado (`claim_membership()` en SQL). El dueño da de alta al personal en *Personal* y cada quien activa su acceso en `/admin/login?modo=activar`.
  - Primer dueño: crea el usuario en Supabase (Authentication → Users → Add user, con *Auto Confirm*) usando el mismo email de su ficha en `tenant_members`.
  - En Authentication → URL Configuration pon tu dominio como *Site URL* y agrega `https://<tu-dominio>/**` a *Redirect URLs* (para el correo de confirmación).
- **Agenda** (`/admin`): vista diaria por especialista y semanal, filtro por persona, cambio de estado a un clic y botón de WhatsApp (`wa.me`) con mensaje según el estado. Alta de citas desde el panel (llamadas o visitas).
- **Estados**: pendiente → confirmada → en curso → terminada, más cancelada y no vino. Las transiciones válidas están en `src/lib/admin/status.ts` y se validan otra vez en SQL; una prueba verifica que ambas tablas coincidan.
- **Catálogos**: servicios y personal (con servicios que ofrece y horario semanal) solo para el dueño; clientes (búsqueda, ficha con notas e historial) para todo el equipo.
- La caja (Sprint 4) será solo del dueño.

## Multi-tenant

`src/proxy.ts` lee el Host, resuelve el tenant (`resolve_tenant` en SQL) y reescribe a `/_sites/[tenant_slug]`:

- `salon-demo.<ROOT_DOMAIN>` → tenant por slug
- `www.minegocio.mx` → tenant por `custom_domain`
- dominio raíz y subdominios reservados (`www`, `admin`, `api`…) → plataforma

En local, con `NEXT_ROOT_DOMAIN=localhost:3000`, abre `http://salon-demo.localhost:3000`.

Mientras no haya dominio propio con subdominios comodín (por ejemplo en `*.vercel.app`), cada salón también se abre por ruta desde el dominio de la plataforma: `https://<tu-proyecto>.vercel.app/s/salon-demo`.

### Vercel

En Project Settings → Environment Variables define `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_ROOT_DOMAIN` (en Production y Preview; el dominio raíz solo se lee en el servidor, no necesita `NEXT_PUBLIC_`) y vuelve a desplegar: las variables `NEXT_PUBLIC_*` se incrustan al compilar. Sin ellas el sitio responde 500 con el mensaje "Configuración incompleta".
El tema (`--primary-color`, `--secondary-color`, `--accent-color`) se inyecta desde `tenants.brand_colors` en `TenantThemeProvider`.

## Despliegue, piloto y hardening (Sprint 5)

- [docs/despliegue.md](docs/despliegue.md): DNS en Cloudflare y comodín en Vercel.
- [docs/piloto.md](docs/piloto.md): onboarding del salón piloto y lista de prueba de humo.
- [docs/recordatorios.md](docs/recordatorios.md): puesta en marcha de los recordatorios por correo (Resend, pg_cron).
- [docs/runbook.md](docs/runbook.md): qué hacer si falla el cron, Resend o Supabase.
- `scripts/concurrency-test.mjs`: N reservas simultáneas al mismo horario; debe confirmarse solo una.
- Cabeceras de seguridad en `next.config.ts` y páginas globales de 404, error y carga.

## Marca: logo y colores

- **Dueño**: `/admin/marca`. **Superadmin**: al final de la ficha de cada salón en `/superadmin`.
- Colores con selector, paletas sugeridas y vista previa en vivo; el texto de botones se adapta solo al color.
- Logo: PNG, JPG o WebP. El navegador lo reduce antes de enviarlo y el servidor lo **valida y re-codifica a WebP** (máx. 512 px y 200 KB; el bucket rechaza más de 256 KB). Se aceptan solo por firma real del archivo (no por extensión): SVG, GIF, HTML y demás se rechazan; EXIF, comentarios y datos pegados al final se eliminan.
- El nombre del archivo lo genera el servidor (`<salón>/logo-<16 hex>.webp`); políticas de Storage y un CHECK en SQL impiden subir o apuntar a otra carpeta.
- Pruebas: `src/lib/branding/__tests__/*` (archivos maliciosos, polyglots, bombas de descompresión, rutas) y `supabase/tests/branding.sql` (RLS y Storage).

## Confirmación por WhatsApp y vista mensual (Sprint 6)

- El botón de WhatsApp de una cita **pendiente** pasa por `admin/citas/[id]/whatsapp`: genera un enlace único (`/confirmar/<token>`), lo agrega al mensaje y redirige a `wa.me`. El token tiene 256 bits, vence a los 7 días o al empezar la cita, y en la base solo se guarda su hash.
- `/confirmar/<token>` es pública (sin login) y respeta tenant y marca. Un GET solo muestra la cita; el botón la pasa de `pending` a `confirmed` (idempotente). Nunca expone datos del cliente ni de otras citas.
- La agenda del panel tiene vista **Mes** además de Día y Semana.
