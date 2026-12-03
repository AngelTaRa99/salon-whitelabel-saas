import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

// Enlaces secretos (token en la URL): sin caché, sin indexar y sin Referer hacia otros sitios.
// La cabecera de una regla posterior sustituye a la general. Se cubren el subdominio/dominio
// propio (/cita/<token>) y el acceso por ruta (/s/<slug>/cita/<token>).
const secretLinkHeaders = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "no-store" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // El formulario de marca sube un logo (el cliente ya lo reduce; el servidor lo revalida).
  // Vercel limita el cuerpo de una función a ~4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/cita/:token", headers: secretLinkHeaders },
      { source: "/s/:slug/cita/:token", headers: secretLinkHeaders },
      { source: "/recordatorios/baja/:token", headers: secretLinkHeaders },
      { source: "/s/:slug/recordatorios/baja/:token", headers: secretLinkHeaders },
    ];
  },
};

export default nextConfig;
