export interface ReminderEmailInput {
  customerName: string;
  salonName: string;
  serviceName: string;
  staffName: string;
  when: string;
  manageUrl: string;
  optOutUrl: string;
  cancellationMinHours: number;
  responsible: string;
  contactEmail: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Sin saltos de línea: evita inyección de cabeceras si el nombre trae caracteres raros. */
function oneLine(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}

function firstName(full: string): string {
  return oneLine(full).split(" ")[0] || "";
}

/** Correo transaccional de recordatorio (texto y HTML). Todo dato variable se escapa. */
export function renderReminderEmail(i: ReminderEmailInput): RenderedEmail {
  const salon = oneLine(i.salonName);
  const hi = firstName(i.customerName) ? `Hola ${firstName(i.customerName)},` : "Hola,";
  const subject = `Recordatorio de tu cita en ${salon}`;
  const detail = `${oneLine(i.serviceName)} con ${oneLine(i.staffName)}, ${i.when}`;
  const change = `Puedes cancelar o cambiar tu cita hasta ${i.cancellationMinHours} horas antes.`;
  const contact = i.contactEmail ? ` Contacto de privacidad: ${oneLine(i.contactEmail)}.` : "";
  const legal = `Recibes este correo porque pediste recordatorios al reservar. Responsable de tus datos: ${oneLine(i.responsible)}.${contact}`;

  const text = [
    hi,
    "",
    `Te recordamos tu cita en ${salon}:`,
    detail,
    "",
    `${change} Hazlo aquí: ${i.manageUrl}`,
    "",
    "---",
    legal,
    `Si ya no quieres recibir recordatorios: ${i.optOutUrl}`,
  ].join("\n");

  const e = escapeHtml;
  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">
<p style="margin:0 0 16px">${e(hi)}</p>
<p style="margin:0 0 8px">Te recordamos tu cita en <strong>${e(salon)}</strong>:</p>
<p style="margin:0 0 16px;padding:12px;background:#f3f3f3;border-radius:6px"><strong>${e(detail)}</strong></p>
<p style="margin:0 0 16px">${e(change)}</p>
<p style="margin:0 0 24px"><a href="${e(i.manageUrl)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">Ver, cancelar o cambiar mi cita</a></p>
<hr style="border:0;border-top:1px solid #e5e5e5;margin:0 0 12px">
<p style="margin:0 0 8px;font-size:12px;color:#666">${e(legal)}</p>
<p style="margin:0;font-size:12px;color:#666"><a href="${e(i.optOutUrl)}" style="color:#666">Dejar de recibir recordatorios</a></p>
</div></body></html>`;
  return { subject, html, text };
}
