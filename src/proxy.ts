import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getEnv, getRootDomain, type Env } from "@/lib/env";
import { TENANT_BASE_HEADER, TENANT_ID_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { parseHost, parseTenantPath } from "@/lib/tenant/host";
import { resolveTenant } from "@/lib/tenant/resolve";
import type { TenantRef } from "@/lib/tenant/types";

/**
 * Proxy multi-tenant (en Next.js 16 `middleware.ts` pasó a llamarse `proxy.ts`).
 *
 * 1. Lee el Host y determina si es la plataforma, un subdominio o un dominio propio.
 * 2. Resuelve el tenant en la base de datos.
 * 3. Reescribe internamente a /_sites/[tenant_slug]/... (la URL del navegador no cambia).
 *
 * En el dominio de la plataforma también acepta /s/<slug>/... (útil en *.vercel.app).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  // Las rutas internas no deben ser accesibles directamente desde el exterior.
  if (pathname === "/_sites" || pathname.startsWith("/_sites/")) {
    return new NextResponse(null, { status: 404 });
  }

  // Evita que un cliente falsifique los headers de tenant.
  const headers = new Headers(request.headers);
  headers.delete(TENANT_ID_HEADER);
  headers.delete(TENANT_SLUG_HEADER);
  headers.delete(TENANT_BASE_HEADER);

  let env: Env;
  let rootDomain: string;
  try {
    env = getEnv();
    rootDomain = getRootDomain();
  } catch (error) {
    // Configuración incompleta (p. ej. variables no definidas en Vercel): mensaje
    // claro en vez de un "Internal Server Error" genérico. No expone valores.
    console.error(error);
    return new NextResponse(
      "Configuración incompleta: faltan variables de entorno (Supabase o dominio raíz). Revisa .env.example.",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  const target = parseHost(request.headers.get("host"), rootDomain);
  let ref: TenantRef;
  let rest = pathname;
  let base = "";
  if (target.kind === "platform") {
    const byPath = parseTenantPath(pathname);
    if (!byPath) {
      // /superadmin vive en el dominio de la plataforma: solo renueva la sesión.
      if (pathname === "/superadmin" || pathname.startsWith("/superadmin/")) {
        const session = await refreshSession(request, headers, env);
        const response = NextResponse.next({ request: { headers } });
        for (const c of session.cookies) response.cookies.set(c.name, c.value, c.options);
        for (const [key, value] of Object.entries(session.headers)) response.headers.set(key, value);
        return response;
      }
      return NextResponse.next({ request: { headers } });
    }
    ref = { slug: byPath.slug };
    rest = byPath.rest || "/";
    base = `/s/${byPath.slug}`;
  } else {
    ref = target.kind === "slug" ? { slug: target.slug } : { domain: target.domain };
  }
  const tenant = await resolveTenant(ref);

  const url = request.nextUrl.clone();
  if (!tenant) {
    // El layout de _sites responde 404 para este slug inválido (empieza con "_").
    url.pathname = "/_sites/_unknown";
    url.search = "";
    return NextResponse.rewrite(url, { request: { headers }, status: 404 });
  }

  headers.set(TENANT_ID_HEADER, tenant.id);
  headers.set(TENANT_SLUG_HEADER, tenant.slug);
  headers.set(TENANT_BASE_HEADER, base);

  // Panel: renueva la sesión de Supabase antes de renderizar. Los Server Components
  // no pueden escribir cookies, así que sin esto la sesión caduca a la hora.
  const isAdmin = rest === "/admin" || rest.startsWith("/admin/");
  const session = isAdmin ? await refreshSession(request, headers, env) : null;

  url.pathname = `/_sites/${tenant.slug}${rest === "/" ? "" : rest}`;
  url.search = search;
  const response = NextResponse.rewrite(url, { request: { headers } });
  if (session) {
    for (const c of session.cookies) response.cookies.set(c.name, c.value, c.options);
    for (const [key, value] of Object.entries(session.headers)) response.headers.set(key, value);
  }
  return response;
}

interface RefreshedSession {
  cookies: { name: string; value: string; options: CookieOptions }[];
  headers: Record<string, string>;
}

async function refreshSession(request: NextRequest, headers: Headers, env: Env): Promise<RefreshedSession> {
  const out: RefreshedSession = { cookies: [], headers: {} };
  try {
    const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items, cacheHeaders) => {
          for (const c of items) request.cookies.set(c.name, c.value);
          out.cookies = items;
          out.headers = cacheHeaders;
        },
      },
    });
    await supabase.auth.getClaims();
    // La página debe ver los tokens renovados, no los de la petición original.
    if (out.cookies.length > 0) headers.set("cookie", request.cookies.toString());
  } catch (error) {
    // Si Auth no responde, la página decide (redirige a login); no se rompe el sitio.
    console.error("No se pudo renovar la sesión", error);
  }
  return out;
}

export const config = {
  matcher: [
    // Excluye assets estáticos y optimización de imágenes.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
