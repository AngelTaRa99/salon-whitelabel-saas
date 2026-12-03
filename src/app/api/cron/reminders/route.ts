import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { runRemindersForReal } from "@/lib/reminders/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sha(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

/** Compara en tiempo constante (se comparan hashes del mismo largo). */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  return timingSafeEqual(sha(given), sha(secret));
}

/**
 * Lo llama pg_cron (Supabase) cada ~10 min con "Authorization: Bearer <CRON_SECRET>".
 * Sin secreto válido responde 401 sin detalles. La respuesta solo trae conteos.
 */
export async function POST(request: Request) {
  if (!authorized(request)) return new NextResponse(null, { status: 401 });
  const result = await runRemindersForReal();
  if ("error" in result) return NextResponse.json({ ok: false, error: result.error }, { status: 503 });
  return NextResponse.json({ ok: true, ...result });
}
