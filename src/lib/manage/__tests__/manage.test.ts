import { describe, expect, it } from "vitest";

import { generateToken, hashToken, isWellFormedToken } from "@/lib/confirmation/token";

import { CANCEL_MESSAGES, RESCHEDULE_MESSAGES } from "../messages";
import { lookupManage, cancelByToken, rescheduleByToken } from "../queries";
import { manageUrl } from "../url";

describe("enlace de gestión", () => {
  it("arma <origen><base>/cita/<token>, con y sin prefijo de ruta", () => {
    expect(manageUrl("https://luna.example.com", "", "tok")).toBe("https://luna.example.com/cita/tok");
    expect(manageUrl("https://example.com", "/s/luna", "tok")).toBe("https://example.com/s/luna/cita/tok");
  });

  it("reutiliza el token del Sprint 6: 256 bits, 43 caracteres, y solo su hash se guarda", () => {
    const token = generateToken();
    expect(isWellFormedToken(token)).toBe(true);
    expect(token).toHaveLength(43);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
  });
});

describe("mensajes", () => {
  it("hay un mensaje para cada resultado posible", () => {
    for (const k of ["cancelled", "already_cancelled", "too_late", "expired", "unavailable", "invalid"] as const) {
      expect(CANCEL_MESSAGES[k].length).toBeGreaterThan(10);
    }
    for (const k of ["rescheduled", "unchanged", "too_late", "limit_reached", "out_of_window", "outside_hours", "slot_taken", "expired", "unavailable", "invalid"] as const) {
      expect(RESCHEDULE_MESSAGES[k].length).toBeGreaterThan(10);
    }
  });

  it("los rechazos ofrecen el WhatsApp del salón como salida cuando ya no se puede por el enlace", () => {
    expect(CANCEL_MESSAGES.too_late).toContain("WhatsApp");
    expect(RESCHEDULE_MESSAGES.too_late).toContain("WhatsApp");
    expect(RESCHEDULE_MESSAGES.limit_reached).toContain("WhatsApp");
  });
});

describe("tokens mal formados no llegan a la base", () => {
  // Con un token que no tiene 43 caracteres base64url ni se intenta la llamada a SQL.
  const bad = ["", "corto", "x".repeat(44), `${"a".repeat(42)}!`, "../../etc/passwd"];

  it("lookupManage los trata como inválidos", async () => {
    for (const t of bad) expect((await lookupManage("t", t)).outcome).toBe("invalid");
  });

  it("cancelar y reprogramar también", async () => {
    for (const t of bad) {
      expect(await cancelByToken("t", t)).toBe("invalid");
      expect((await rescheduleByToken("t", t, new Date())).outcome).toBe("invalid");
    }
  });
});
