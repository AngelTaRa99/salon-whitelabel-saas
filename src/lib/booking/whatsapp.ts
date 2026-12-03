export interface BookingSummary {
  tenantName: string;
  serviceName: string;
  staffName: string;
  /** Fecha y hora ya formateadas en la zona del salón. */
  when: string;
  price: string;
  customerName: string;
}

export function buildWhatsAppText(s: BookingSummary): string {
  return [
    `Hola ${s.tenantName}, acabo de reservar en línea:`,
    `• Servicio: ${s.serviceName}`,
    `• Con: ${s.staffName}`,
    `• Fecha: ${s.when}`,
    `• Precio: ${s.price}`,
    `• A nombre de: ${s.customerName}`,
  ].join("\n");
}

/** Enlace wa.me con el resumen prellenado, o null si el salón no tiene WhatsApp. */
export function buildWhatsAppUrl(phone: string | null, s: BookingSummary): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildWhatsAppText(s))}`;
}
