import { describe, expect, it } from "vitest";

import { appointmentMessage, countryCodeFrom, toWhatsAppNumber, whatsAppLink } from "../whatsapp";

describe("whatsapp del panel", () => {
  it("agrega la lada del salón a números de 10 dígitos", () => {
    expect(countryCodeFrom("5216621234567")).toBe("521");
    expect(countryCodeFrom(null)).toBe("52");
    expect(toWhatsAppNumber("662 123 4567", "5216620000000")).toBe("5216621234567");
    expect(toWhatsAppNumber("6621234567")).toBe("526621234567");
  });

  it("respeta números internacionales y rechaza inválidos", () => {
    expect(toWhatsAppNumber("+1 (555) 123-4567")).toBe("15551234567");
    expect(toWhatsAppNumber("12345")).toBeNull();
    expect(whatsAppLink("", "hola")).toBeNull();
  });

  it("arma el enlace con el texto codificado", () => {
    expect(whatsAppLink("6621234567", "Hola & adiós")).toBe("https://wa.me/526621234567?text=Hola%20%26%20adi%C3%B3s");
  });

  it("cambia el mensaje según el estado", () => {
    const base = { tenantName: "Salón", customerName: "Ana López", serviceName: "Corte", staffName: "Carlos", when: "lunes 10:00" };
    expect(appointmentMessage({ ...base, status: "pending" })).toContain("¿Nos confirmas");
    expect(appointmentMessage({ ...base, status: "pending" })).not.toContain("http");
    expect(appointmentMessage({ ...base, status: "confirmed" })).toContain("Hola Ana,");
    expect(appointmentMessage({ ...base, status: "cancelled" })).toContain("cancelada");
  });

  it("incluye el enlace de confirmación solo en citas pendientes", () => {
    const base = { tenantName: "Salón", customerName: "Ana López", serviceName: "Corte", staffName: "Carlos", when: "lunes 10:00" };
    const confirmUrl = "https://salon.example.com/confirmar/abc";
    expect(appointmentMessage({ ...base, status: "pending", confirmUrl })).toContain(confirmUrl);
    expect(appointmentMessage({ ...base, status: "confirmed", confirmUrl })).not.toContain(confirmUrl);
    expect(appointmentMessage({ ...base, status: "cancelled", confirmUrl })).not.toContain(confirmUrl);
  });

  it("incluye el enlace de gestión en citas pendientes y confirmadas, y en ninguna otra", () => {
    const base = { tenantName: "Salón", customerName: "Ana López", serviceName: "Corte", staffName: "Carlos", when: "lunes 10:00" };
    const manageUrl = "https://salon.example.com/cita/abc";
    expect(appointmentMessage({ ...base, status: "pending", manageUrl })).toContain(manageUrl);
    expect(appointmentMessage({ ...base, status: "confirmed", manageUrl })).toContain(manageUrl);
    for (const status of ["cancelled", "completed", "no_show"]) {
      expect(appointmentMessage({ ...base, status, manageUrl })).not.toContain(manageUrl);
    }
    expect(appointmentMessage({ ...base, status: "confirmed" })).not.toContain("http");
  });
});

