import type { Metadata } from "next";
import type { ReactNode } from "react";

// Depende de la sesión: nunca se prerenderiza en el build (no requiere variables de entorno).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Superadmin",
  robots: { index: false, follow: false },
};

export default function SuperadminRootLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-muted/40">{children}</div>;
}
