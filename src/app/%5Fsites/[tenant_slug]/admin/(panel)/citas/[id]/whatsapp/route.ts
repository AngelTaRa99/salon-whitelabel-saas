import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { getAppointment } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { appointmentMessage, whatsAppLink } from "@/lib/admin/whatsapp";
import { formatDateTime } from "@/lib/booking/format";
import { confirmationUrl, generateToken, hashToken } from "@/lib/confirmation/token";
import { manageUrl } from "@/lib/manage/url";

export const dynamic = "force-dynamic";

/**
 * Botón de WhatsApp de una cita: genera un enlace de confirmación (si está pendiente) y uno
 * para que el cliente cambie o cancele (pendiente o confirmada). Tokens aleatorios con
 * vencimiento, solo su hash se guarda. Redirige a wa.me con el mensaje ya armado. Requiere sesión del panel; el tenant sale del proxy.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin();
  const { id } = await params;
  const a = await getAppointment(ctx, id);
  if (!a) return new NextResponse("No encontrada", { status: 404 });

  const back = NextResponse.redirect(new URL(ctx.href(`/citas/${a.id}`), await origin()));
  let confirmUrl: string | undefined;
  if (a.status === "pending") {
    const token = generateToken();
    const { error } = await ctx.db.rpc("issue_confirmation_token", {
      p_appointment_id: a.id,
      p_token_hash: hashToken(token),
    });
    // Si no se pudo emitir (p. ej. la cita ya empezó) se manda el mensaje sin enlace.
    if (!error) confirmUrl = confirmationUrl(await origin(), ctx.base, token);
  }
  let manageLink: string | undefined;
  if (a.status === "pending" || a.status === "confirmed") {
    const token = generateToken();
    const { error } = await ctx.db.rpc("issue_manage_token", {
      p_appointment_id: a.id,
      p_token_hash: hashToken(token),
    });
    if (!error) manageLink = manageUrl(await origin(), ctx.base, token);
  }
  const wa = whatsAppLink(
    a.customerPhone,
    appointmentMessage({
      tenantName: ctx.tenant.name,
      customerName: a.customerName,
      serviceName: a.serviceName,
      staffName: a.staffName,
      when: formatDateTime(a.start, ctx.tenant.timezone),
      status: a.status,
      confirmUrl,
      manageUrl: manageLink,
    }),
    ctx.tenant.whatsappPhone,
  );
  if (!wa) return back;
  const res = NextResponse.redirect(wa);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
