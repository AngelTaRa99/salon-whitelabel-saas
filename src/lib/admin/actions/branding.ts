"use server";

import { saveBranding } from "@/lib/branding/apply";
import { parseBrandingForm } from "@/lib/branding/schema";

import type { FormState } from "../errors";
import { requireAdmin } from "../session";

/** Marca del salón (colores y logo). Solo el dueño; las políticas SQL lo refuerzan. */
export async function updateBranding(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const parsed = parseBrandingForm(form);
  if (!parsed.ok) return { error: parsed.error };

  const { data: current } = await ctx.db.from("tenants").select("logo_path").eq("id", ctx.tenant.id).maybeSingle();
  return saveBranding({
    db: ctx.db,
    tenantId: ctx.tenant.id,
    input: parsed.data,
    currentLogoPath: (current?.logo_path as string | null | undefined) ?? null,
    persist: async (colors, logo) => {
      const patch: Record<string, unknown> = { brand_colors: colors };
      if (logo.changed) patch.logo_path = logo.path;
      const { data, error } = await ctx.db.from("tenants").update(patch).eq("id", ctx.tenant.id).select("id");
      if (error) return error;
      return data?.length ? null : { code: "42501" };
    },
  });
}
