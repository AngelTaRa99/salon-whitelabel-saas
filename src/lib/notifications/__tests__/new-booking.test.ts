import { describe, expect, it, vi } from "vitest";

import { notifyNewBooking, renderNewBookingEmail, uniqueRecipients, type NewBookingNotice, type NotifyDeps } from "../new-booking";

const notice: NewBookingNotice = {
  salonName: "Salón <b>X</b>",
  serviceName: "Corte\nBcc: a@b.c",
  staffName: "Luis",
  when: "mañana 10:00",
  customerName: "Ana <script>",
  customerPhone: "5511111111",
  notes: "sin <i>prisa</i>",
  panelUrl: "https://a.x.com/admin",
};

describe("renderNewBookingEmail", () => {
  it("escapa HTML, no deja saltos de línea en el asunto e incluye el enlace", () => {
    const m = renderNewBookingEmail(notice);
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<i>");
    expect(m.text).toContain("https://a.x.com/admin");
    expect(m.text).toContain("5511111111");
  });
  it("omite las notas si no hay", () => {
    expect(renderNewBookingEmail({ ...notice, notes: null }).text).not.toContain("Notas:");
  });
});

describe("uniqueRecipients", () => {
  it("quita duplicados (sin importar mayúsculas) y correos inválidos", () => {
    const r = uniqueRecipients([
      { email: "Ana@x.com", full_name: "Ana", role: "owner" },
      { email: "ana@x.com", full_name: "Ana", role: "staff" },
      { email: "malo", full_name: "M", role: "staff" },
    ]);
    expect(r.map((x) => x.email)).toEqual(["ana@x.com"]);
  });
});

describe("notifyNewBooking", () => {
  const mk = (send: NotifyDeps["send"], list = [{ email: "a@x.com", full_name: "A", role: "owner" }, { email: "b@x.com", full_name: "B", role: "staff" }]) => {
    const deps: NotifyDeps = { recipients: async () => list, send, config: { apiKey: "k", from: "r@x.com" }, key: (e) => `k-${e}` };
    return deps;
  };
  it("manda un correo a cada uno, sin enlace de baja", async () => {
    const send = vi.fn(async () => ({ kind: "sent", providerId: "m" }) as const);
    expect(await notifyNewBooking(mk(send), notice)).toEqual({ sent: 2, failed: 0 });
    const arg = (send.mock.calls[0] as unknown as [{ to: string; idempotencyKey: string; optOutUrl?: string }])[0];
    expect(arg.to).toBe("a@x.com");
    expect(arg.idempotencyKey).toBe("k-a@x.com");
    expect(arg.optOutUrl).toBeUndefined();
  });
  it("reintenta una vez ante 'retry' y un fallo no frena al otro", async () => {
    const send = vi
      .fn<NotifyDeps["send"]>()
      .mockResolvedValueOnce({ kind: "retry", error: "resend_503" })
      .mockResolvedValueOnce({ kind: "retry", error: "resend_503" })
      .mockResolvedValueOnce({ kind: "sent", providerId: "m" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await notifyNewBooking(mk(send), notice)).toEqual({ sent: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(3);
  });
  it("si no se pueden leer los destinatarios o el envío lanza, no lanza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = mk(vi.fn(async () => { throw new Error("x"); }));
    expect((await notifyNewBooking(deps, notice)).failed).toBe(2);
    const bad = { ...deps, recipients: async () => { throw new Error("db"); } };
    expect(await notifyNewBooking(bad, notice)).toEqual({ sent: 0, failed: 1 });
  });
});
