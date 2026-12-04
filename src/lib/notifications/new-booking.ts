import { escapeHtml } from "@/lib/reminders/email";
import type { SendInput, SendResult } from "@/lib/reminders/resend";

export interface NewBookingNotice {
  salonName: string;
  serviceName: string;
  staffName: string;
  when: string;
  customerName: string;
  customerPhone: string;
  notes: string | null;
  panelUrl: string;
}

export interface Recipient {
  email: string;
  full_name: string;
  role: string;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function oneLine(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}

/** Correo interno para el dueño y el especialista. Todo dato variable se escapa. */
export function renderNewBookingEmail(i: NewBookingNotice): { subject: string; html: string; text: string } {
  const when = oneLine(i.when);
  const subject = `Nueva cita: ${oneLine(i.serviceName)}, ${when}`;
  const lines = [
    `Servicio: ${oneLine(i.serviceName)}`,
    `Cuándo: ${when}`,
    `Con: ${oneLine(i.staffName)}`,
    `Cliente: ${oneLine(i.customerName)}`,
    `Teléfono: ${oneLine(i.customerPhone)}`,
    ...(i.notes ? [`Notas: ${oneLine(i.notes)}`] : []),
  ];
  const text = [`Entró una cita nueva en ${oneLine(i.salonName)}.`, "", ...lines, "", `Ábrela en tu agenda: ${i.panelUrl}`].join("\n");
  const e = escapeHtml;
  const rows = lines
    .map((l) => {
      const [k, ...v] = l.split(": ");
      return `<tr><td style="padding:4px 12px 4px 0;color:#666">${e(k ?? "")}</td><td style="padding:4px 0"><strong>${e(v.join(": "))}</strong></td></tr>`;
    })
    .join("");
  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">
<p style="margin:0 0 16px">Entró una cita nueva en <strong>${e(oneLine(i.salonName))}</strong>.</p>
<table style="border-collapse:collapse;margin:0 0 20px;font-size:14px">${rows}</table>
<p style="margin:0"><a href="${e(i.panelUrl)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">Abrir mi agenda</a></p>
</div></body></html>`;
  return { subject, html, text };
}

export interface NotifyDeps {
  recipients(): Promise<Recipient[]>;
  send(input: SendInput): Promise<SendResult>;
  config: { apiKey: string; from: string };
  /** Llave de idempotencia por destinatario (un reintento no duplica el correo). */
  key(email: string): string;
}

/** Quita duplicados (un dueño que también es el especialista recibe un solo correo) y correos inválidos. */
export function uniqueRecipients(list: Recipient[]): Recipient[] {
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const r of list) {
    const k = r.email.trim().toLowerCase();
    if (!EMAIL_RE.test(k) || seen.has(k)) continue;
    seen.add(k);
    out.push({ ...r, email: k });
  }
  return out;
}

export interface NotifySummary {
  sent: number;
  failed: number;
}

/** Envía el aviso a cada destinatario; un fallo no frena a los demás ni rompe la reserva. */
export async function notifyNewBooking(deps: NotifyDeps, notice: NewBookingNotice): Promise<NotifySummary> {
  const out: NotifySummary = { sent: 0, failed: 0 };
  let list: Recipient[];
  try {
    list = uniqueRecipients(await deps.recipients());
  } catch {
    return { sent: 0, failed: 1 };
  }
  if (list.length === 0) {
    console.warn("aviso de cita nueva: sin destinatarios (¿dueño o especialista sin correo válido o inactivo?)");
    return out;
  }
  const mail = renderNewBookingEmail(notice);
  for (const r of list) {
    const input: SendInput = { ...deps.config, to: r.email, idempotencyKey: deps.key(r.email), ...mail };
    let res: SendResult = { kind: "retry", error: "internal" };
    for (let attempt = 0; attempt < 2 && res.kind === "retry"; attempt++) {
      try {
        res = await deps.send(input);
      } catch {
        res = { kind: "retry", error: "internal" };
      }
    }
    if (res.kind === "sent") {
      out.sent++;
      console.info("aviso de cita nueva enviado", { providerId: res.providerId });
    } else {
      out.failed++;
      console.error("aviso de cita nueva no enviado", { reason: res.error });
    }
  }
  return out;
}
