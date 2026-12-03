import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Enlaces del correo de recordatorio. El de baja no se guarda: es el id del trabajo más una
 * firma HMAC (clave derivada de CRON_SECRET), así un reintento genera el mismo enlace y no
 * hay enlaces muertos. Sin la clave nadie puede fabricar uno; con uno solo se da de baja a
 * ese cliente en ese salón (y la baja solo evita correos, nunca revela datos).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPTOUT_RE = /^[A-Za-z0-9_-]{44}$/;

function key(secret: string): Buffer {
  return createHmac("sha256", secret).update("reminder-optout-v1").digest();
}

function tag(secret: string, tenantId: string, jobId: string): Buffer {
  return createHmac("sha256", key(secret)).update(`${tenantId}|${jobId}`).digest().subarray(0, 16);
}

export function signOptOut(secret: string, tenantId: string, jobId: string): string {
  if (!UUID_RE.test(jobId)) throw new Error("jobId inválido");
  const id = Buffer.from(jobId.replace(/-/g, ""), "hex").toString("base64url");
  return id + tag(secret, tenantId, jobId).toString("base64url");
}

/** Devuelve el id del trabajo si la firma es válida para ese salón; si no, null. */
export function verifyOptOut(secret: string, tenantId: string, token: unknown): string | null {
  if (typeof token !== "string" || !OPTOUT_RE.test(token)) return null;
  const hex = Buffer.from(token.slice(0, 22), "base64url").toString("hex");
  if (hex.length !== 32) return null;
  const jobId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const given = Buffer.from(token.slice(22), "base64url");
  const expected = tag(secret, tenantId, jobId);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return jobId;
}

export function isOptOutShape(value: unknown): value is string {
  return typeof value === "string" && OPTOUT_RE.test(value);
}

/** Origen y prefijo públicos del salón: dominio propio, subdominio o acceso por /s/<slug>. */
export function tenantBaseUrl(t: { slug: string; customDomain: string | null }, rootDomain: string): string {
  if (t.customDomain) return `https://${t.customDomain}`;
  const local = /^localhost(:\d+)?$/.test(rootDomain);
  // En *.vercel.app y localhost no hay subdominios por salón: se entra por /s/<slug>.
  if (local) return `http://${rootDomain}/s/${t.slug}`;
  if (rootDomain.endsWith(".vercel.app")) return `https://${rootDomain}/s/${t.slug}`;
  return `https://${t.slug}.${rootDomain}`;
}
