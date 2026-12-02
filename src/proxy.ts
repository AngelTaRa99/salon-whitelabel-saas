import { NextResponse, type NextRequest } from "next/server";

import { getEnv } from "@/lib/env";
import { TENANT_ID_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { parseHost } from "@/lib/tenant/host";
import { resolveTenant } from "@/lib/tenant/resolve";
import type { TenantRef } from "@/lib/tenant/types";

/**
 * Proxy multi-tenant (en Next.js 16 `middleware.ts` pasó a llamarse `proxy.ts`).
 *
 * 1. Lee el Host y determina si es la plataforma, un subdominio o un dominio propio.
 * 2. Resuelve el tenant en la base de datos.
 * 3. Reescribe internamente a /_sites/[tenant_slug]/... (la URL del navegador no cambia).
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

  const target = parseHost(request.headers.get("host"), getEnv().NEXT_PUBLIC_ROOT_DOMAIN);
  if (target.kind === "platform") {
    return NextResponse.next({ request: { headers } });
  }

  const ref: TenantRef =
    target.kind === "slug" ? { slug: target.slug } : { domain: target.domain };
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

  url.pathname = `/_sites/${tenant.slug}${pathname === "/" ? "" : pathname}`;
  url.search = search;
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  matcher: [
    // Excluye assets estáticos y optimización de imágenes.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
