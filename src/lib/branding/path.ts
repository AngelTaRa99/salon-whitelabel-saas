export const BRANDING_BUCKET = "branding";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LOGO_NAME = "logo-[0-9a-f]{16}\\.webp";

/** Ruta nueva y única: "<salón>/logo-<16 hex>.webp". El nombre nunca viene del usuario. */
export function newLogoPath(tenantId: string): string {
  const random = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${tenantId.toLowerCase()}/logo-${random}.webp`;
}

/** ¿Es una ruta de logo válida (y, si se da el salón, de ESE salón)? */
export function isLogoPath(path: string | null | undefined, tenantId?: string): path is string {
  if (typeof path !== "string") return false;
  const folder = tenantId ? tenantId.toLowerCase().replace(/[^0-9a-f-]/g, "x") : UUID;
  return new RegExp(`^${folder}/${LOGO_NAME}$`).test(path);
}

/** URL pública del logo, o null si no hay logo o la ruta no tiene la forma esperada. */
export function logoUrl(path: string | null | undefined, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (!isLogoPath(path) || !supabaseUrl) return null;
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${BRANDING_BUCKET}/${path}`;
}
