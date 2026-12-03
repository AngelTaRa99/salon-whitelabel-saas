import type { SupabaseClient } from "@supabase/supabase-js";

import { DEFAULT_BRAND_COLORS } from "@/lib/tenant/theme";
import { brandColorsSchema, type BrandColors } from "@/lib/tenant/types";

import { logoUrl } from "./path";

/** Marca actual del salón, leída fresca de la base (sin la caché del proxy). */
export async function getBranding(db: SupabaseClient, tenantId: string): Promise<{ colors: BrandColors; logoUrl: string | null }> {
  const { data, error } = await db.from("tenants").select("brand_colors, logo_path").eq("id", tenantId).maybeSingle();
  if (error) throw new Error(`No se pudo cargar la marca: ${error.message}`);
  const parsed = brandColorsSchema.safeParse(data?.brand_colors);
  return {
    colors: parsed.success ? parsed.data : DEFAULT_BRAND_COLORS,
    logoUrl: logoUrl(data?.logo_path as string | null | undefined),
  };
}
