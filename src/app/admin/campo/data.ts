import "server-only";
import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { canOperateOccasion } from "@/app/_authz/occasion";
import { listRequests } from "@/modules/crm";
import { listReservations } from "@/modules/inventory";
import { dayKeyFor, listCheckIns, listOccasionsForTerm } from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";

const QUICK_REQUESTS = 5;

/** Una excusa tardía pide motivo para aprobarse (ADR-060 regla 5): esa se abre en la bandeja. */
export function isLate(payload: unknown): boolean {
  return typeof payload === "object" && payload !== null && "lateSubmission" in payload
    ? (payload as { lateSubmission?: unknown }).lateSubmission === true
    : false;
}

export async function getFieldDay(roles: AdminAreaRoles) {
  const actor = roles.actor;
  const term = await getCurrentTerm();
  const today = dayKeyFor(new Date());
  const candidates = term ? await listOccasionsForTerm(term.id, ["OPEN", "DRAFT"]) : [];
  const todays = candidates.filter(
    (item) => item.status === "OPEN" || dayKeyFor(item.startsAt) === today,
  );
  const operable = (
    await Promise.all(
      todays.map(async (item) => ((await canOperateOccasion(actor, item)) ? item : null)),
    )
  ).filter((item) => item !== null);
  const counts = await Promise.all(
    operable.map(async (item) => {
      const rows = await listCheckIns(item.id, ["APPROVED", "PENDING"]);
      return {
        approved: rows.filter((row) => row.status === "APPROVED").length,
        pending: rows.filter((row) => row.status === "PENDING").length,
      };
    }),
  );
  const excuses = roles.isAdmin
    ? await listRequests({
        status: "PENDING",
        kind: "EXCUSE",
        order: "oldest",
        page: 1,
        pageSize: QUICK_REQUESTS,
      })
    : { rows: [], total: 0 };
  // Entregar y recibir inventario (ADR-168 regla 6 enmendada por ADR-191): lo que empieza hoy o ya
  // empezó sin entregarse, y lo que vence hoy o ya se venció sin volver.
  const finDeHoy = new Date(`${today}T23:59:59-05:00`);
  const inventario = roles.operatesInventory ? await listReservations(actor.personId) : [];
  const porEntregar = inventario.filter(
    (row) => row.status === "CONFIRMED" && row.startsAt <= finDeHoy,
  );
  const porRecibir = inventario.filter((row) => row.status === "OUT" && row.endsAt <= finDeHoy);
  const openOnes = operable.filter((item) => item.status === "OPEN");
  const onlyOpen = openOnes.length === 1 ? openOnes[0] : undefined;
  const nothing =
    operable.length === 0 &&
    excuses.rows.length === 0 &&
    roles.competitions.length === 0 &&
    porEntregar.length === 0 &&
    porRecibir.length === 0;

  return { operable, counts, excuses, porEntregar, porRecibir, onlyOpen, nothing };
}
