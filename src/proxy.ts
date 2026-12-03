import { NextResponse, type NextRequest } from "next/server";

import { getEnv, getRootDomain } from "@/lib/env";
import { TENANT_ID_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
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

  let rootDomain: string;
  try {
    getEnv();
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
  if (target.kind === "platform") {
    const byPath = parseTenantPath(pathname);
    if (!byPath) return NextResponse.next({ request: { headers } });
    ref = { slug: byPath.slug };
    rest = byPath.rest || "/";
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

  url.pathname = `/_sites/${tenant.slug}${rest === "/" ? "" : rest}`;
  url.search = search;
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  matcher: [
    // Excluye assets estáticos y optimización de imágenes.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
