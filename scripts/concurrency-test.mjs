#!/usr/bin/env node
// Prueba de concurrencia: lanza N reservas simultáneas al MISMO horario y comprueba
// que exactamente UNA se confirme (las demás deben fallar con SLOT_TAKEN).
//
// Uso (Node 20+):
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
//   node scripts/concurrency-test.mjs <tenant_id> <service_id> <staff_id> <inicio_ISO> [N=10]
//
// Ejemplo de inicio_ISO: 2026-12-10T16:00:00Z (el horario debe estar libre y dentro del
// horario del especialista). Crea UNA cita de prueba a nombre de "PRUEBA CONCURRENCIA";
// bórrala después (ver docs/piloto.md).
const [tenant, service, staff, start, nArg] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!tenant || !service || !staff || !start || !url || !key) {
  console.error("Faltan argumentos o variables de entorno. Lee el encabezado de este archivo.");
  process.exit(2);
}
const n = Number(nArg ?? 10);

// Desde el Sprint 8 la reserva exige la versión legal vigente.
const legalRes = await fetch(`${url}/rest/v1/rpc/current_legal_version`, {
  method: "POST",
  headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
  body: "{}",
});
const legalVersion = await legalRes.json().catch(() => null);

async function book(i) {
  // Un teléfono distinto por intento, para no chocar con el límite por teléfono.
  const phone = `55${String(10000000 + Math.floor(Math.random() * 89999999))}`;
  const res = await fetch(`${url}/rest/v1/rpc/book_appointment`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      p_tenant_id: tenant, p_service_id: service, p_staff_id: staff, p_start_at: start,
      p_customer_name: `PRUEBA CONCURRENCIA ${i}`, p_customer_phone: phone, p_legal_version: legalVersion,
    }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok ? "OK" : (body.message ?? `HTTP ${res.status}`);
}

const results = await Promise.all(Array.from({ length: n }, (_, i) => book(i + 1)));
const tally = results.reduce((m, r) => ((m[r] = (m[r] ?? 0) + 1), m), {});
console.log(`Resultados de ${n} intentos simultáneos:`, tally);
const ok = tally.OK ?? 0;
const taken = tally.SLOT_TAKEN ?? 0;
if (ok === 1 && ok + taken === n) {
  console.log("PASÓ: solo una reserva se confirmó; el resto recibió SLOT_TAKEN.");
} else {
  console.error("FALLÓ: se esperaba exactamente 1 OK y el resto SLOT_TAKEN. Revisa los códigos de arriba (p. ej. OUTSIDE_WORKING_HOURS si el horario no es válido).");
  process.exit(1);
}
