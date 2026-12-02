import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";

import { TenantThemeProvider } from "@/components/tenant/tenant-theme-provider";
import { resolveTenant } from "@/lib/tenant/resolve";

type Props = {
  children: ReactNode;
  params: Promise<{ tenant_slug: string }>;
};

const getTenant = cache((slug: string) => resolveTenant({ slug }));

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { tenant_slug } = await params;
  const tenant = await getTenant(tenant_slug);
  return { title: tenant?.name ?? "Salón no encontrado" };
}

export default async function TenantLayout({ children, params }: Props) {
  const { tenant_slug } = await params;
  const tenant = await getTenant(tenant_slug);
  if (!tenant) notFound();

  if (tenant.isSuspended) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="text-lg">Este sitio no está disponible temporalmente.</p>
      </main>
    );
  }

  return <TenantThemeProvider tenant={tenant}>{children}</TenantThemeProvider>;
}
