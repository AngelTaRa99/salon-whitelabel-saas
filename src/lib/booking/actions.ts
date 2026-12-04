"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { getRootDomain } from "@/lib/env";
import { notifyNewBookingForReal } from "@/lib/notifications/service";
import { tenantBaseUrl } from "@/lib/reminders/links";
import { consentInput } from "@/lib/legal/consent";
import { LEGAL_VERSION } from "@/lib/legal/version";
import { createAnonClient } from "@/lib/supabase/anon";
import { TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";
import type { Tenant } from "@/lib/tenant/types";

import { getAvailableSlots } from "./availability";
import { getBookingCatalog } from "./catalog";
import { bookingErrorCode, bookingErrorMessage } from "./errors";
import { formatDateTime, formatPrice, formatTime } from "./format";
import { allowRequest } from "./rate-limit";
import { buildWhatsAppUrl } from "./whatsapp";

/**
 * Server Actions del portal público. El tenant SIEMPRE sale del header que
 * escribe el proxy (que además borra cualquier valor enviado por el cliente),
 * nunca de los argumentos. Precio, duración y staff se validan otra vez en SQL
 * dentro de book_appointment().
 */

async function currentTenant(): Promise<{ tenant: Tenant; ip: string } | null> {
  const h = await headers();
  const slug = h.get(TENANT_SLUG_HEADER);
  if (!slug) return null;
  const tenant = await resolveTenant({ slug });
  if (!tenant || tenant.isSuspended) return null;
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return { tenant, ip };
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const slotsInput = z.object({
  serviceId: z.guid(),
  staffId: z.guid().nullable(),
  date: dateSchema,
});

export interface SlotOption {
  start: string;
  label: string;
  staffIds: string[];
}

export type SlotsResult = { ok: true; slots: SlotOption[] } | { ok: false; error: string };

export async function fetchSlots(input: z.input<typeof slotsInput>): Promise<SlotsResult> {
  const parsed = slotsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Solicitud inválida." };
  const ctx = await currentTenant();
  if (!ctx) return { ok: false, error: bookingErrorMessage("TENANT_UNAVAILABLE") };
  if (!allowRequest(`slots:${ctx.ip}`, 60, 60_000)) {
    return { ok: false, error: bookingErrorMessage("RATE_LIMITED") };
  }

  const { tenant } = ctx;
  const slots = await getAvailableSlots({ tenantId: tenant.id, timeZone: tenant.timezone, ...parsed.data });
  return {
    ok: true,
    slots: slots.map((s) => ({
      start: s.start.toISOString(),
      label: formatTime(s.start, tenant.timezone),
      staffIds: s.staffIds,
    })),
  };
}

const bookingInput = z.object({
  serviceId: z.guid(),
  staffId: z.guid().nullable(),
  start: z.string().datetime(),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(10).max(15)),
  customerEmail: z
    .string()
    .trim()
    .max(255)
    .transform((v) => v || null)
    .pipe(z.string().email().nullable()),
  notes: z.string().trim().max(500).optional(),
  ...consentInput.shape,
});

export type BookingInput = z.input<typeof bookingInput>;

export type BookingResult =
  | {
      ok: true;
      serviceName: string;
      staffName: string;
      when: string;
      price: string;
      whatsappUrl: string | null;
    }
  | { ok: false; error: string; slotTaken?: boolean };

export async function createBooking(input: BookingInput): Promise<BookingResult> {
  // La casilla del aviso de privacidad y los términos es obligatoria (y SQL la exige otra vez).
  if (input.acceptedTerms !== true) return { ok: false, error: bookingErrorMessage("CONSENT_REQUIRED") };
  const parsed = bookingInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: bookingErrorMessage("INVALID_CUSTOMER") };
  const ctx = await currentTenant();
  if (!ctx) return { ok: false, error: bookingErrorMessage("TENANT_UNAVAILABLE") };
  if (!allowRequest(`book:${ctx.ip}`, 5, 10 * 60_000)) {
    return { ok: false, error: bookingErrorMessage("RATE_LIMITED") };
  }

  const { tenant } = ctx;
  const data = parsed.data;
  const start = new Date(data.start);

  // Recalcula la disponibilidad en servidor: el slot debe existir para el
  // servicio/staff pedidos. Para "Cualquiera disponible" se prueban, en orden
  // aleatorio, los especialistas libres de ese horario.
  const catalog = await getBookingCatalog(tenant.id);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tenant.timezone }).format(start);
  const slots = await getAvailableSlots({
    tenantId: tenant.id,
    timeZone: tenant.timezone,
    serviceId: data.serviceId,
    staffId: data.staffId,
    date,
    catalog,
  });
  const slot = slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot) return { ok: false, error: bookingErrorMessage("SLOT_TAKEN"), slotTaken: true };

  const candidates = data.staffId ? [data.staffId] : shuffle(slot.staffIds);
  const db = createAnonClient();

  for (const staffId of candidates) {
    const { data: rows, error } = await db.rpc("book_appointment", {
      p_tenant_id: tenant.id,
      p_service_id: data.serviceId,
      p_staff_id: staffId,
      p_start_at: start.toISOString(),
      p_customer_name: data.customerName,
      p_customer_phone: data.customerPhone,
      p_customer_email: data.customerEmail,
      p_notes: data.notes || null,
      p_legal_version: LEGAL_VERSION,
      p_consent_reminders: data.remindersEmail && data.customerEmail !== null,
    });

    if (error) {
      const code = bookingErrorCode(error);
      if (code === "SLOT_TAKEN" && candidates.length > 1) continue;
      // El cliente sí aceptó: si SQL pide consentimiento es que la versión del código y la de la base no coinciden.
      if (code === "CONSENT_REQUIRED") {
        console.error("book_appointment rechazó la versión legal", LEGAL_VERSION);
        return { ok: false, error: bookingErrorMessage("LEGAL_VERSION_STALE") };
      }
      // Solo código y mensaje: "details" de Postgres puede traer valores del cliente (teléfono, correo).
      if (!code) console.error("book_appointment falló", { code: error.code, message: error.message });
      return { ok: false, error: bookingErrorMessage(code ?? ""), slotTaken: code === "SLOT_TAKEN" };
    }

    const row = z
      .object({
        start_at: z.string(),
        total_price: z.coerce.number(),
        service_name: z.string(),
        staff_name: z.string(),
      })
      .parse(Array.isArray(rows) ? rows[0] : rows);

    const summary = {
      tenantName: tenant.name,
      serviceName: row.service_name,
      staffName: row.staff_name,
      when: formatDateTime(new Date(row.start_at), tenant.timezone),
      price: formatPrice(row.total_price),
      customerName: data.customerName,
    };
    // Aviso interno al dueño y al especialista, después de responderle al cliente.
    after(async () => {
      try {
        await notifyNewBookingForReal({
          tenantId: tenant.id,
          staffId,
          appointmentKey: `${tenant.id}|${staffId}|${row.start_at}|${data.customerPhone}`,
          notice: {
            salonName: tenant.name,
            serviceName: row.service_name,
            staffName: row.staff_name,
            when: summary.when,
            customerName: data.customerName,
            customerPhone: data.customerPhone,
            notes: data.notes || null,
            panelUrl: `${tenantBaseUrl({ slug: tenant.slug, customDomain: null }, getRootDomain())}/admin`,
          },
        });
      } catch {
        console.error("aviso de cita nueva falló");
      }
    });
    return {
      ok: true,
      serviceName: summary.serviceName,
      staffName: summary.staffName,
      when: summary.when,
      price: summary.price,
      whatsappUrl: buildWhatsAppUrl(tenant.whatsappPhone, summary),
    };
  }

  return { ok: false, error: bookingErrorMessage("SLOT_TAKEN"), slotTaken: true };
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = tmp;
  }
  return copy;
}
