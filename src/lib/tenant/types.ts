import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const brandColorsSchema = z.object({
  primary: hexColor.default("#000000"),
  secondary: hexColor.default("#ffffff"),
  accent: hexColor.default("#4f46e5"),
});

export type BrandColors = z.infer<typeof brandColorsSchema>;

/** Forma de la fila devuelta por la función SQL resolve_tenant(). */
export const tenantRowSchema = z.object({
  id: z.guid(),
  slug: z.string(),
  name: z.string(),
  brand_colors: brandColorsSchema.catch({
    primary: "#000000",
    secondary: "#ffffff",
    accent: "#4f46e5",
  }),
  timezone: z.string(),
  is_suspended: z.boolean(),
  // Opcional para no romper si la migración del Sprint 2 aún no está aplicada.
  whatsapp_phone: z.string().nullable().optional(),
});

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  brandColors: BrandColors;
  timezone: string;
  isSuspended: boolean;
  /** Número (solo dígitos, con lada) al que el cliente manda el resumen por wa.me. */
  whatsappPhone: string | null;
}

export type TenantRef = { slug: string } | { domain: string };

export function toTenant(row: z.infer<typeof tenantRowSchema>): Tenant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brandColors: row.brand_colors,
    timezone: row.timezone,
    isSuspended: row.is_suspended,
    whatsappPhone: row.whatsapp_phone ?? null,
  };
}
