/**
 * Enlaces wa.me del panel hacia el cliente. El portal guarda el teléfono como lo
 * escribió el cliente (10 a 15 dígitos). En México se suele escribir sin lada
 * (10 dígitos), y wa.me la necesita: se toma la del WhatsApp del salón o 52.
 */
const DEFAULT_COUNTRY_CODE = "52";

export function countryCodeFrom(tenantPhone: string | null | undefined): string {
  const digits = tenantPhone?.replace(/\D/g, "") ?? "";
  return digits.length > 10 ? digits.slice(0, digits.length - 10) : DEFAULT_COUNTRY_CODE;
}

/** Número internacional (solo dígitos) para wa.me, o null si no es válido. */
export function toWhatsAppNumber(phone: string | null | undefined, tenantPhone?: string | null): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.length === 10) return countryCodeFrom(tenantPhone) + digits;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function whatsAppLink(
  phone: string | null | undefined,
  text: string,
  tenantPhone?: string | null,
): string | null {
  const number = toWhatsAppNumber(phone, tenantPhone);
  if (!number) return null;
  return text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`;
}

export interface AppointmentMessageInput {
  tenantName: string;
  customerName: string;
  serviceName: string;
  staffName: string;
  /** Fecha y hora ya formateadas en la zona del salón. */
  when: string;
  status: string;
  /** Enlace para que el cliente confirme solo; se incluye en el mensaje de citas pendientes. */
  confirmUrl?: string;
  /** Enlace para que el cliente cambie o cancele su cita (citas pendientes y confirmadas). */
  manageUrl?: string;
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function manageSuffix(url: string | undefined): string {
  return url ? ` Si necesitas cambiarla o cancelarla, hazlo aquí: ${url}` : "";
}

/** Mensaje prellenado según el estado de la cita. */
export function appointmentMessage(a: AppointmentMessageInput): string {
  const hi = `Hola ${firstName(a.customerName)}, te escribimos de ${a.tenantName}.`;
  const detail = `${a.serviceName} con ${a.staffName}, ${a.when}`;
  switch (a.status) {
    case "pending":
      return `${a.confirmUrl
        ? `${hi} Recibimos tu cita: ${detail}. Confírmala con un toque aquí: ${a.confirmUrl}`
        : `${hi} Recibimos tu cita: ${detail}. ¿Nos confirmas tu asistencia?`}${manageSuffix(a.manageUrl)}`;
    case "confirmed":
      return `${hi} Te recordamos tu cita: ${detail}. ¡Te esperamos!${manageSuffix(a.manageUrl)}`;
    case "cancelled":
      return `${hi} Tu cita (${detail}) quedó cancelada. Si quieres reagendar, con gusto te ayudamos.`;
    case "no_show":
      return `${hi} Te esperábamos para tu cita (${detail}). ¿Quieres reagendar?`;
    case "completed":
      return `${hi} ¡Gracias por tu visita! Esperamos verte pronto.`;
    default:
      return `${hi} Sobre tu cita: ${detail}.`;
  }
}
