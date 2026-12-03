/** WhatsApp de contacto comercial por defecto (México, con lada de país). */
export const DEFAULT_CONTACT_WHATSAPP = "526531551504";

export const CONTACT_MESSAGE =
  "Hola, vi la plataforma de reservas para salones y barberías y me gustaría contratarla para mi negocio. ¿Me pueden dar más información?";

/**
 * Enlace wa.me para contratar la plataforma. El número sale de
 * NEXT_PUBLIC_CONTACT_WHATSAPP (solo dígitos, con código de país; se ignoran
 * espacios, guiones y "+"). Si falta o no es válido, usa el predeterminado.
 */
export function contactWhatsAppLink(raw: string | undefined = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP): string {
  const digits = raw?.replace(/\D/g, "") ?? "";
  const number = digits.length >= 11 && digits.length <= 15 ? digits : DEFAULT_CONTACT_WHATSAPP;
  return `https://wa.me/${number}?text=${encodeURIComponent(CONTACT_MESSAGE)}`;
}
