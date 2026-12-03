import { LegalDocument } from "@/components/legal/legal-document";
import { loadLegalPage } from "@/lib/legal/page";
import { privacyNotice } from "@/lib/legal/templates";

type Props = { params: Promise<{ tenant_slug: string }> };

export const dynamic = "force-dynamic";
export const metadata = { title: "Aviso de privacidad" };

export default async function PrivacyPage({ params }: Props) {
  const { tenant_slug } = await params;
  const { info, backHref } = await loadLegalPage(tenant_slug);
  return (
    <main className="mx-auto w-full max-w-2xl">
      <LegalDocument doc={privacyNotice(info)} backHref={backHref} />
    </main>
  );
}
