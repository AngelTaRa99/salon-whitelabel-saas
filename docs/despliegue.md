# Despliegue: Cloudflare + Vercel con subdominios comodín

Objetivo: que `https://<slug>.tudominio.com` abra el portal de cada salón y que un salón pueda usar su propio dominio.

## 1. Vercel

1. Proyecto desplegado desde `main` con las variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_ROOT_DOMAIN=tudominio.com` (sin `https://`).
2. *Settings → Domains*: agrega `tudominio.com` y `*.tudominio.com`.
3. Un dominio comodín en Vercel **exige usar sus nameservers** (o delegar `_acme-challenge`) para emitir el certificado. Con Cloudflare lo más simple es el método de abajo.

## 2. Cloudflare

Opción recomendada (Cloudflare solo como DNS, sin proxy):

| Tipo  | Nombre | Destino                | Proxy                  |
|-------|--------|------------------------|------------------------|
| A     | `@`    | `76.76.21.21`          | **Solo DNS (nube gris)** |
| CNAME | `*`    | `cname.vercel-dns.com` | **Solo DNS (nube gris)** |

- Verifica los valores exactos que Vercel muestra en *Domains* (pueden variar por proyecto).
- Si Vercel pide el registro `_acme-challenge` (NS) para el comodín, créalo tal como lo indica.
- Con la nube naranja (proxy) activa, SSL/TLS debe estar en **Full (strict)** o habrá bucles de redirección.

## 3. Dominio propio de un salón

1. El salón agrega en su DNS: `CNAME www → cname.vercel-dns.com`.
2. Tú agregas `www.sudominio.mx` en Vercel *Domains*.
3. En `/superadmin`, abre el salón y escribe ese dominio en *Dominio propio* (en minúsculas, sin `https://`).

## 4. Supabase Auth

*Authentication → URL Configuration*: *Site URL* = `https://tudominio.com`; en *Redirect URLs* agrega `https://*.tudominio.com/**` y los dominios propios que uses.

## 5. Verificación rápida

- `https://tudominio.com` → página de la plataforma.
- `https://<slug>.tudominio.com` → portal del salón; `/admin` → login.
- `https://slug-que-no-existe.tudominio.com` → 404.
- `https://tudominio.com/superadmin` → panel de plataforma.
