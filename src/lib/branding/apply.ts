import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { adminErrorMessage, type DbError, type FormState } from "@/lib/admin/errors";
import { clearTenantCache } from "@/lib/tenant/resolve";

import { LOGO_ERRORS, processLogo } from "./image";
import { BRANDING_BUCKET, isLogoPath, newLogoPath } from "./path";
import type { BrandingInput } from "./schema";

export type LogoChange = { changed: false } | { changed: true; path: string | null };

/**
 * Flujo común de "guardar marca" (dueño y superadmin):
 * 1. Si hay logo nuevo: lo valida y optimiza (processLogo) y lo sube con la sesión del
 *    usuario, así que las políticas de Storage deciden si puede escribir en esa carpeta.
 * 2. Guarda colores y ruta del logo. Si falla, borra el archivo recién subido.
 * 3. Solo si todo salió bien, borra el logo anterior (así nunca se queda un salón sin logo).
 */
export async function saveBranding(opts: {
  db: SupabaseClient;
  tenantId: string;
  input: BrandingInput;
  currentLogoPath: string | null;
  persist: (colors: BrandingInput["colors"], logo: LogoChange) => Promise<DbError | null>;
}): Promise<FormState> {
  const { db, tenantId, input, currentLogoPath, persist } = opts;
  const bucket = db.storage.from(BRANDING_BUCKET);

  let change: LogoChange = { changed: false };
  let uploaded: string | null = null;

  if (input.logo) {
    const result = await processLogo(new Uint8Array(await input.logo.arrayBuffer()));
    if (!result.ok) return { error: LOGO_ERRORS[result.code] };
    const path = newLogoPath(tenantId);
    const { error } = await bucket.upload(path, result.bytes, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) return { error: "No se pudo subir el logo. Intenta de nuevo." };
    uploaded = path;
    change = { changed: true, path };
  } else if (input.removeLogo) {
    change = { changed: true, path: null };
  }

  const error = await persist(input.colors, change);
  if (error) {
    if (uploaded) await bucket.remove([uploaded]);
    return { error: adminErrorMessage(error) };
  }

  if (change.changed && isLogoPath(currentLogoPath, tenantId)) {
    // Mejor esfuerzo: un archivo huérfano pesa poco; un error aquí no debe fallar el guardado.
    await bucket.remove([currentLogoPath]).catch(() => undefined);
  }
  clearTenantCache();
  revalidatePath("/", "layout");
  return { ok: "Cambios guardados." };
}
