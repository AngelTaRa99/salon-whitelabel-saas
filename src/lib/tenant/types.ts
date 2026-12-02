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
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  brand_colors: brandColorsSchema.catch({
    primary: "#000000",
    secondary: "#ffffff",
    accent: "#4f46e5",
  }),
  timezone: z.string(),
  is_suspended: z.boolean(),
});

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  brandColors: BrandColors;
  timezone: string;
  isSuspended: boolean;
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
  };
}
