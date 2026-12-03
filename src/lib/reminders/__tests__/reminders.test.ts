import { describe, expect, it, vi } from "vitest";

import { renderReminderEmail, escapeHtml } from "../email";
import { signOptOut, tenantBaseUrl, verifyOptOut } from "../links";
import { sendEmail } from "../resend";
import { runReminders, type ClaimedReminder, type RunDeps } from "../run";

const SECRET = "s".repeat(32);
const TENANT = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";

describe("enlace de baja", () => {
  it("firma y verifica; mide 44 caracteres y es determinista", () => {
    const t = signOptOut(SECRET, TENANT, JOB);
    expect(t).toHaveLength(44);
    expect(signOptOut(SECRET, TENANT, JOB)).toBe(t);
    expect(verifyOptOut(SECRET, TENANT, t)).toBe(JOB);
  });
  it("rechaza otro salón, otra clave, firma alterada y basura", () => {
    const t = signOptOut(SECRET, TENANT, JOB);
    expect(verifyOptOut(SECRET, "33333333-3333-4333-8333-333333333333", t)).toBeNull();
    expect(verifyOptOut("otra-clave-otra-clave-otra-clave-12", TENANT, t)).toBeNull();
    expect(verifyOptOut(SECRET, TENANT, t.slice(0, 22) + (t[22] === "A" ? "B" : "A") + t.slice(23))).toBeNull();
    expect(verifyOptOut(SECRET, TENANT, "x")).toBeNull();
    expect(verifyOptOut(SECRET, TENANT, 42)).toBeNull();
  });
});

describe("tenantBaseUrl", () => {
  it("dominio propio, subdominio, vercel.app y localhost", () => {
    expect(tenantBaseUrl({ slug: "a", customDomain: "citas.a.mx" }, "x.com")).toBe("https://citas.a.mx");
    expect(tenantBaseUrl({ slug: "a", customDomain: null }, "x.com")).toBe("https://a.x.com");
    expect(tenantBaseUrl({ slug: "a", customDomain: null }, "app.vercel.app")).toBe("https://app.vercel.app/s/a");
    expect(tenantBaseUrl({ slug: "a", customDomain: null }, "localhost:3000")).toBe("http://localhost:3000/s/a");
  });
});

describe("correo", () => {
  const base = {
    customerName: "Ana <b>López</b>",
    salonName: 'Salón <i>"X"</i>\nBcc: a@b.c',
    serviceName: "Corte",
    staffName: "Luis",
    when: "mañana 10:00",
    manageUrl: "https://a.x.com/cita/T",
    optOutUrl: "https://a.x.com/recordatorios/baja/T",
    cancellationMinHours: 12,
    responsible: "Mi Salón SA",
    contactEmail: "p@x.com",
  };
  it("escapa HTML y no deja saltos de línea en el asunto", () => {
    const m = renderReminderEmail(base);
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).not.toContain("<i>");
    expect(m.html).toContain("&lt;");
    expect(m.text).toContain(base.manageUrl);
    expect(m.text).toContain(base.optOutUrl);
    expect(m.text).toContain("12 horas");
    expect(m.text).toContain("Mi Salón SA");
  });
  it("escapeHtml", () => expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;"));
});

describe("sendEmail", () => {
  const input = { apiKey: "k", from: "a@b.c", to: "x@y.z", subject: "s", html: "h", text: "t", idempotencyKey: "j", optOutUrl: "https://u" };
  const resp = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
  it("clasifica respuestas", async () => {
    expect(await sendEmail(input, resp(200, { id: "m1" }) as unknown as typeof fetch)).toEqual({ kind: "sent", providerId: "m1" });
    expect((await sendEmail(input, resp(429) as unknown as typeof fetch)).kind).toBe("retry");
    expect((await sendEmail(input, resp(503) as unknown as typeof fetch)).kind).toBe("retry");
    expect((await sendEmail(input, resp(422) as unknown as typeof fetch)).kind).toBe("failed");
    expect((await sendEmail(input, (async () => { throw new Error("x"); }) as unknown as typeof fetch)).kind).toBe("retry");
  });
  it("manda la llave de idempotencia y la baja", async () => {
    const f = resp(200, { id: "m" });
    await sendEmail(input, f as unknown as typeof fetch);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("j");
    expect(String(init.body)).toContain("List-Unsubscribe");
  });
});

describe("runReminders", () => {
  const job = (over: Partial<ClaimedReminder> = {}): ClaimedReminder => ({
    job_id: JOB, tenant_id: TENANT, appointment_id: "a", attempts: 1, customer_name: "Ana", customer_email: "ana@x.com",
    salon_name: "Salón", salon_slug: "salon", custom_domain: null, timezone: "America/Mexico_City", contact_email: "p@x.com",
    legal_name: "SA", service_name: "Corte", staff_name: "Luis", start_at: "2026-12-10T18:00:00Z", cancellation_min_hours: 12, ...over,
  });
  const mk = (jobs: ClaimedReminder[], send: RunDeps["send"]) => {
    const complete = vi.fn(async () => {});
    const prepare = vi.fn(async () => {});
    const deps: RunDeps = {
      claim: async () => jobs, prepare, complete, send,
      config: { secret: SECRET, apiKey: "k", from: "r@x.com", rootDomain: "x.com", limit: 20, dailyCap: 100 },
    };
    return { deps, complete, prepare };
  };

  it("envía, genera enlace de gestión y registra", async () => {
    const send = vi.fn(async () => ({ kind: "sent", providerId: "m1" }) as const);
    const { deps, complete, prepare } = mk([job()], send);
    expect(await runReminders(deps)).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });
    expect(prepare).toHaveBeenCalledOnce();
    const arg = (send.mock.calls[0] as unknown as [{ text: string; idempotencyKey: string }])[0];
    expect(arg.idempotencyKey).toBe(JOB);
    expect(arg.text).toMatch(/https:\/\/salon\.x\.com\/cita\/[A-Za-z0-9_-]{43}/);
    expect(complete).toHaveBeenCalledWith(JOB, "sent", "m1", null);
  });
  it("correo inválido falla sin enviar; un error no frena a los demás", async () => {
    const send = vi.fn(async () => ({ kind: "retry", error: "resend_503" }) as const);
    const { deps, complete } = mk([job({ customer_email: "malo" }), job({ job_id: "33333333-3333-4333-8333-333333333333" })], send);
    const r = await runReminders(deps);
    expect(r).toEqual({ claimed: 2, sent: 0, retried: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith(JOB, "failed", null, "no_email");
  });
  it("una excepción interna se registra como reintento sin datos personales", async () => {
    const send = vi.fn(async () => { throw new Error("ana@x.com boom"); });
    const { deps, complete } = mk([job()], send as unknown as RunDeps["send"]);
    expect((await runReminders(deps)).retried).toBe(1);
    expect(complete).toHaveBeenCalledWith(JOB, "retry", null, "internal");
  });
});
