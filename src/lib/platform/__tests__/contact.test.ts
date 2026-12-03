import { describe, expect, it } from "vitest";

import { CONTACT_MESSAGE, DEFAULT_CONTACT_WHATSAPP, contactWhatsAppLink } from "../contact";

const text = `?text=${encodeURIComponent(CONTACT_MESSAGE)}`;

describe("contactWhatsAppLink", () => {
  it("usa el número por defecto si no hay variable", () => {
    expect(contactWhatsAppLink(undefined)).toBe(`https://wa.me/${DEFAULT_CONTACT_WHATSAPP}${text}`);
  });
  it("limpia símbolos del número configurado", () => {
    expect(contactWhatsAppLink("+52 653 155 1504")).toBe(`https://wa.me/526531551504${text}`);
  });
  it("ignora números inválidos", () => {
    expect(contactWhatsAppLink("12345")).toBe(`https://wa.me/${DEFAULT_CONTACT_WHATSAPP}${text}`);
  });
});
