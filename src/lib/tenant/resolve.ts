import { createAnonClient } from "@/lib/supabase/anon";

import { tenantRowSchema, toTenant, type Tenant, type TenantRef } from "./types";

const TTL_MS = 30_000;
const cache = new Map<string, { expires: number; tenant: Tenant | null }>();

/** Olvida los tenants en caché de esta instancia (tras editar la marca). */
export function clearTenantCache(): void {
  cache.clear();
}

function cacheKey(ref: TenantRef): string {
  return "slug" in ref ? `s:${ref.slug}` : `d:${ref.domain}`;
}

/**
 * Resuelve un tenant por slug o dominio propio vía la función SQL `resolve_tenant`
 * (SECURITY DEFINER; expone solo branding). Devuelve null si no existe.
 * Caché en memoria por instancia con TTL corto: es solo una optimización, la fuente
 * de verdad es la base de datos.
 */
export async function resolveTenant(ref: TenantRef): Promise<Tenant | null> {
  const key = cacheKey(ref);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.tenant;

  const args = "slug" in ref ? { p_slug: ref.slug } : { p_domain: ref.domain };
  const { data, error } = await createAnonClient().rpc("resolve_tenant", args);
  if (error) throw new Error(`resolve_tenant falló: ${error.message}`);

  const rows = tenantRowSchema.array().parse(data ?? []);
  const first = rows[0];
  const tenant = first ? toTenant(first) : null;

  cache.set(key, { expires: Date.now() + TTL_MS, tenant });
  return tenant;
}
