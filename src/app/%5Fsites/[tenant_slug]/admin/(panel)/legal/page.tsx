import { ActionForm } from "@/components/admin/action-form";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { acceptServiceTerms, updateLegalInfo } from "@/lib/admin/actions/legal";
import { formatDate } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/admin/session";
import { getLegalStatus } from "@/lib/legal/admin";
import { legalInfoComplete, serviceTerms } from "@/lib/legal/templates";
import { LEGAL_VERSION } from "@/lib/legal/version";

export const dynamic = "force-dynamic";

/** Datos del responsable (aviso de privacidad) y términos del servicio. Solo el dueño. */
export default async function LegalPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  const status = await getLegalStatus(ctx);
  const accepted = status.serviceTermsVersion === LEGAL_VERSION && status.serviceTermsAcceptedAt;
  const terms = serviceTerms();
  const base = ctx.base;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Aviso legal</h1>
        <p className="text-sm text-muted-foreground">
          Tu salón es el responsable de los datos de sus clientes. Estos datos aparecen en tu aviso de privacidad, que tus clientes
          aceptan al reservar.
        </p>
      </div>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Datos del responsable</CardTitle>
        <ActionForm action={updateLegalInfo} submitLabel="Guardar datos legales">
          <Field label="Nombre o razón social" htmlFor="legal_name" hint="Como persona física o moral que presta el servicio.">
            <Input id="legal_name" name="legal_name" required minLength={2} maxLength={200} defaultValue={status.info.legalName ?? ""} />
          </Field>
          <Field label="Domicilio" htmlFor="legal_address" hint="Calle, número, colonia, ciudad y código postal.">
            <Textarea id="legal_address" name="legal_address" required minLength={5} maxLength={400} defaultValue={status.info.legalAddress ?? ""} />
          </Field>
          <Field label="Correo para solicitudes de privacidad" htmlFor="privacy_contact_email" hint="Ahí tus clientes pedirán acceso, rectificación, cancelación u oposición. Debes revisarlo.">
            <Input id="privacy_contact_email" name="privacy_contact_email" type="email" required maxLength={255} defaultValue={status.info.contactEmail ?? ""} />
          </Field>
        </ActionForm>
        <p className="text-sm">
          Así lo ven tus clientes:{" "}
          <a href={`${base}/privacidad`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            aviso de privacidad
          </a>{" "}
          ·{" "}
          <a href={`${base}/terminos`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            términos de uso
          </a>
          .
        </p>
        {legalInfoComplete(status.info) ? null : (
          <p className="text-sm text-amber-800">Faltan datos: sin ellos tu aviso de privacidad queda incompleto.</p>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Términos del servicio y encargo de datos</CardTitle>
        <p className="text-sm text-muted-foreground">
          Estos términos regulan la relación entre tu salón y la plataforma, que guarda los datos de tus clientes por tu cuenta.
        </p>
        <details className="rounded-md border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Leer los términos (versión {terms.version})</summary>
          <div className="mt-3 flex flex-col gap-3">
            {terms.sections.map((s) => (
              <section key={s.heading} className="flex flex-col gap-1">
                <h3 className="font-semibold">{s.heading}</h3>
                {s.paragraphs?.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                {s.items ? (
                  <ul className="list-disc space-y-1 pl-5">
                    {s.items.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        </details>
        {accepted && status.serviceTermsAcceptedAt ? (
          <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            Aceptados el {formatDate(status.serviceTermsAcceptedAt, ctx.tenant.timezone)} (versión {status.serviceTermsVersion}).
          </p>
        ) : (
          <ActionForm action={acceptServiceTerms} submitLabel="Aceptar términos del servicio">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="accept" required className="mt-0.5 size-4 shrink-0" />
              <span>Soy el dueño del salón, he leído los términos del servicio y los acepto en su nombre.</span>
            </label>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
