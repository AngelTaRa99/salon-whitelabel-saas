import { z } from "zod";

import { MAX_UPLOAD_BYTES } from "./limits";

const color = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, `El color ${label} debe ser un hex como #be185d.`)
    .transform((v) => v.toLowerCase());

const brandingInput = z.object({
  primary: color("principal"),
  secondary: color("secundario"),
  accent: color("de acento"),
  remove_logo: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

export interface BrandingInput {
  colors: { primary: string; secondary: string; accent: string };
  removeLogo: boolean;
  /** Archivo recibido (aún sin validar su contenido), o null si no se subió ninguno. */
  logo: File | null;
}

/** Lee y valida el formulario de marca. El contenido del archivo lo valida processLogo(). */
export function parseBrandingForm(form: FormData): { ok: true; data: BrandingInput } | { ok: false; error: string } {
  const parsed = brandingInput.safeParse({
    primary: form.get("primary") ?? "",
    secondary: form.get("secondary") ?? "",
    accent: form.get("accent") ?? "",
    remove_logo: form.get("remove_logo"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisa los colores." };

  const file = form.get("logo");
  let logo: File | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "La imagen pesa más de 4 MB. Elige una más ligera." };
    logo = file;
  }
  const { primary, secondary, accent, remove_logo } = parsed.data;
  return { ok: true, data: { colors: { primary, secondary, accent }, removeLogo: remove_logo && !logo, logo } };
}
