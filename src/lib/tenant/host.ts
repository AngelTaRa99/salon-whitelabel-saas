/**
 * Resolución pura (sin I/O) de un header Host a una referencia de tenant.
 * Se mantiene separada para poder probarla con vitest.
 */

/** Subdominios que pertenecen a la plataforma y nunca a un tenant. */
export const RESERVED_SUBDOMAINS: ReadonlySet<string> = new Set([
  "www",
  "app",
  "admin",
  "api",
  "superadmin",
  "mail",
  "static",
  "assets",
]);

export type HostTarget =
  | { kind: "platform" }
  | { kind: "slug"; slug: string }
  | { kind: "custom_domain"; domain: string };

const SLUG_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

function stripPort(host: string): string {
  return host.replace(/:\d+$/, "");
}

export function normalizeHost(rawHost: string | null | undefined): string {
  return stripPort((rawHost ?? "").trim().toLowerCase()).replace(/\.$/, "");
}

/**
 * @param rawHost  valor del header Host (puede incluir puerto)
 * @param rootDomain dominio raíz de la plataforma, p. ej. "midominio.com" o "localhost:3000"
 */
export function parseHost(rawHost: string | null | undefined, rootDomain: string): HostTarget {
  const host = normalizeHost(rawHost);
  const root = normalizeHost(rootDomain);

  if (host === "" || host === root) return { kind: "platform" };

  const suffix = `.${root}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    // Solo se admite un nivel de subdominio: a.b.root no es un tenant válido.
    if (RESERVED_SUBDOMAINS.has(sub)) return { kind: "platform" };
    if (!sub.includes(".") && sub.length <= 63 && SLUG_RE.test(sub)) {
      return { kind: "slug", slug: sub };
    }
    return { kind: "custom_domain", domain: host };
  }

  // IPs y hosts internos de Vercel/preview no son tenants.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.endsWith(".vercel.app")) {
    return { kind: "platform" };
  }

  return { kind: "custom_domain", domain: host };
}

/**
 * Acceso a un tenant por ruta desde el dominio de la plataforma: `/s/<slug>/...`.
 * Sirve mientras no hay dominio con subdominios comodín (p. ej. en *.vercel.app,
 * donde no se pueden crear subdominios propios). Devuelve null si no aplica.
 */
export function parseTenantPath(pathname: string): { slug: string; rest: string } | null {
  const match = /^\/s\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!match) return null;
  const slug = (match[1] ?? "").toLowerCase();
  if (slug.length > 63 || !SLUG_RE.test(slug) || RESERVED_SUBDOMAINS.has(slug)) return null;
  return { slug, rest: match[2] ?? "" };
}
