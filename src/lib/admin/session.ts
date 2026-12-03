import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { createSessionClient } from "@/lib/supabase/server";
import { TENANT_BASE_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";
import type { Tenant } from "@/lib/tenant/types";

export type MemberRole = "owner" | "staff";

export interface AdminContext {
  db: SupabaseClient;
  tenant: Tenant;
  member: { id: string; fullName: string; role: MemberRole; email: string };
  isOwner: boolean;
  /** Prefijo público del salón ("" o "/s/<slug>"). */
  base: string;
  /** URL pública de una ruta del panel: href("/clientes") -> "<base>/admin/clientes". */
  href: (path?: string) => string;
}

/** Tenant y prefijo de la petición actual (los escribe el proxy, no el cliente). */
export async function currentSite(): Promise<{ tenant: Tenant; base: string } | null> {
  const h = await headers();
  const slug = h.get(TENANT_SLUG_HEADER);
  if (!slug) return null;
  const tenant = await resolveTenant({ slug });
  if (!tenant) return null;
  const base = h.get(TENANT_BASE_HEADER) ?? "";
  return { tenant, base: base.startsWith("/s/") ? base : "" };
}

export function adminHref(base: string, path = ""): string {
  return `${base}/admin${path === "/" ? "" : path}`;
}

const memberRow = z.object({
  id: z.string(),
  tenant_id: z.string(),
  full_name: z.string(),
  email: z.string(),
  role: z.enum(["superadmin", "owner", "staff"]),
});

export type AccessProblem = "no-session" | "no-access" | "other-salon";

/**
 * Sesión del panel para la petición actual. Una vez por request (cache de React).
 * Si la cuenta aún no está vinculada a su ficha, intenta vincularla por email
 * (claim_membership). Nunca confía en datos del cliente: tenant por header del
 * proxy, usuario validado con Supabase Auth y permisos reforzados por RLS.
 */
export const loadAdmin = cache(async (): Promise<AdminContext | { problem: AccessProblem; base: string }> => {
  const site = await currentSite();
  if (!site) redirect("/");
  const { tenant, base } = site;
  const db = await createSessionClient();

  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return { problem: "no-session", base };

  let { data } = await db
    .from("tenant_members")
    .select("id, tenant_id, full_name, email, role")
    .eq("user_id", auth.user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (!data) {
    const { data: claimed } = await db.rpc("claim_membership");
    if (claimed) {
      ({ data } = await db
        .from("tenant_members")
        .select("id, tenant_id, full_name, email, role")
        .eq("user_id", auth.user.id)
        .eq("is_active", true)
        .maybeSingle());
    }
  }
  const parsed = memberRow.safeParse(data);
  if (!parsed.success || parsed.data.role === "superadmin") return { problem: "no-access", base };
  if (parsed.data.tenant_id !== tenant.id) return { problem: "other-salon", base };

  const role = parsed.data.role;
  return {
    db,
    tenant,
    member: { id: parsed.data.id, fullName: parsed.data.full_name, role, email: parsed.data.email },
    isOwner: role === "owner",
    base,
    href: (path = "") => adminHref(base, path),
  };
});

/**
 * Exige sesión del panel; si no la hay, redirige al login. Con `ownerOnly`, el
 * staff vuelve a la agenda. Úsalo en cada página y en cada Server Action.
 */
export async function requireAdmin(opts: { ownerOnly?: boolean } = {}): Promise<AdminContext> {
  const ctx = await loadAdmin();
  if ("problem" in ctx) {
    const qs = ctx.problem === "no-session" ? "" : `?error=${ctx.problem}`;
    redirect(`${adminHref(ctx.base, "/login")}${qs}`);
  }
  if (opts.ownerOnly && !ctx.isOwner) redirect(ctx.href());
  return ctx;
}
