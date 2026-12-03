#!/usr/bin/env bash
# Sprint 12: varias ejecuciones del cron a la vez no reclaman el mismo recordatorio dos veces.
# Usar SOLO en una base de pruebas con las migraciones aplicadas (nunca en producción):
#   PSQL="psql -h /tmp -p 5544 -U postgres -d t" supabase/tests/concurrent_claim.sh
# Crea datos, lanza 6 reclamadores en paralelo con el rol service_role, revisa y borra lo que creó.
set -euo pipefail
PSQL=${PSQL:?define PSQL con el comando psql de la base de pruebas}
P="$PSQL -v ON_ERROR_STOP=1 -q -At"
T=dddddddd-0000-0000-0000-000000000001

cleanup() { $P -c "DELETE FROM tenants WHERE id = '$T'" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

$P <<SQL
INSERT INTO tenants (id, slug, name, timezone, reminders_email_enabled, legal_name, legal_address, privacy_contact_email)
VALUES ('$T', 'conc', 'Conc', 'America/Mexico_City', TRUE, 'Conc SA', 'Calle 1, CDMX', 'p@x.com');
INSERT INTO services (id, tenant_id, name, duration_minutes, price) VALUES ('dddddddd-0000-0000-0000-0000000000f1', '$T', 'Corte', 30, 1);
INSERT INTO tenant_members (id, tenant_id, user_id, full_name, email, role)
SELECT ('dddddddd-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, '$T', NULL, 'E' || g, 'e' || g || '@x.com', 'staff' FROM generate_series(1, 10) g;
INSERT INTO customers (id, tenant_id, full_name, phone, email)
SELECT ('dddddddd-0000-0000-0000-00000000' || lpad(g::text, 4, '0'))::uuid, '$T', 'C' || g, '55' || lpad(g::text, 8, '0'), 'c' || g || '@x.com' FROM generate_series(1, 400) g;
INSERT INTO consents (tenant_id, customer_id, purpose, document_version, accepted)
SELECT '$T', c.id, 'reminders_email', current_legal_version(), TRUE FROM customers c WHERE c.tenant_id = '$T';
-- Citas de 4 a 23 h adelante (40 por especialista). El "ahora" lo fija el reloj real: se pasa en p_now a las 12:00 locales.
INSERT INTO appointments (tenant_id, service_id, staff_id, customer_id, start_at, end_at, total_price, status)
SELECT '$T', 'dddddddd-0000-0000-0000-0000000000f1',
       ('dddddddd-0000-0000-0000-0000000001' || lpad(((g - 1) / 40 + 1)::text, 2, '0'))::uuid,
       ('dddddddd-0000-0000-0000-00000000' || lpad(g::text, 4, '0'))::uuid,
       base.t0 + interval '4 hours' + ((g - 1) % 40) * interval '30 minutes',
       base.t0 + interval '4 hours 30 minutes' + ((g - 1) % 40) * interval '30 minutes', 1, 'pending'
FROM generate_series(1, 400) g,
     (SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + 1) + time '12:00') AT TIME ZONE 'America/Mexico_City' AS t0) base;
SQL
NOW=$($P -c "SELECT (((now() AT TIME ZONE 'America/Mexico_City')::date + 1) + time '12:00') AT TIME ZONE 'America/Mexico_City'")

OUT=$(mktemp -d)
for w in 1 2 3 4 5 6; do
  (
    for _ in $(seq 1 40); do
      $P -c "SET ROLE service_role; SELECT job_id FROM claim_reminders(10, 100000, '$NOW')" || true
    done > "$OUT/$w.txt"
  ) &
done
wait

ALL=$(cat "$OUT"/*.txt | grep -E '^[0-9a-f-]{36}$' | sort | wc -l | tr -d ' ')
UNIQ=$(cat "$OUT"/*.txt | grep -E '^[0-9a-f-]{36}$' | sort -u | wc -l | tr -d ' ')
IN_DB=$($P -c "SELECT count(*) FROM reminder_jobs WHERE tenant_id = '$T'")
echo "reclamados=$ALL distintos=$UNIQ filas=$IN_DB esperado=400"
rm -rf "$OUT"
if [ "$ALL" = "$UNIQ" ] && [ "$ALL" = 400 ] && [ "$IN_DB" = 400 ]; then echo "PASÓ"; else echo "FALLÓ"; exit 1; fi
