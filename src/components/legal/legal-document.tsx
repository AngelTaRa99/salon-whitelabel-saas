import { LEGAL_VERSION_DATE } from "@/lib/legal/version";
import type { LegalDoc } from "@/lib/legal/types";

/** Página de texto legal. Solo renderiza texto de plantillas (nunca HTML de la base). */
export function LegalDocument({ doc, backHref }: { doc: LegalDoc; backHref: string }) {
  return (
    <article className="flex flex-col gap-5 px-4 py-6">
      <a href={backHref} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Volver a reservar
      </a>
      <header>
        <h1 className="text-xl font-semibold">{doc.title}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Versión {doc.version} · {LEGAL_VERSION_DATE}
        </p>
      </header>
      {doc.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{s.heading}</h2>
          {s.paragraphs?.map((p) => (
            <p key={p} className="text-sm leading-relaxed">
              {p}
            </p>
          ))}
          {s.items ? (
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {s.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </article>
  );
}
