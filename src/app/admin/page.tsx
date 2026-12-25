import { redirect } from "next/navigation";
import { type AdminAreaRoles, requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { Dashboard } from "./_components/Dashboard";
import { hasPanorama, Panorama } from "./_components/Panorama";

// Inicio de la Operación (ADR-037, ADR-169): el Panorama con los bloques de los roles del actor y,
// para ADMIN, su tablero de pendientes.

/** A dónde entra quien no tiene bloque en el Panorama: derecho a lo suyo. */
function ownHome(roles: AdminAreaRoles): string {
  const { ledGroups, evaluatedGroups, competitions, boardSeats } = roles;
  if (
    roles.isCafMember &&
    boardSeats.length === 0 &&
    !roles.isBoard &&
    ledGroups.length === 0 &&
    evaluatedGroups.length === 0 &&
    competitions.length === 0 &&
    !roles.operatesInventory
  ) {
    return "/admin/cotizaciones";
  }
  const committee = roles.committees[0]?.committee;
  if (committee) return `/admin/comites/${committee.slug}`;
  if (ledGroups[0]) return `/admin/permanencia/grupos/${ledGroups[0].id}`;
  if (evaluatedGroups.length > 0) return "/admin/permanencia/evaluaciones";
  if (roles.isBoard) return "/admin/junta";
  if (competitions[0]) {
    const { competitionId, operator } = competitions[0];
    return `/admin/the-games/${competitionId}${operator ? "" : "/juez"}`;
  }
  if (roles.managesInventory) return "/admin/inventario";
  if (roles.operatesInventory) return "/admin/campo";
  // Un cargo de la junta que solo decide avales entra a ellos (ADR-195).
  return boardSeats.length > 0 ? "/admin/avales" : "/app";
}

export default async function AdminHome() {
  const roles = await requireAdminAreaRoles("/admin");
  if (!roles.isAdmin && !hasPanorama(roles)) redirect(ownHome(roles));
  const term = await getCurrentTerm();
  return (
    <div className="admin-dashboard flex flex-col gap-6">
      <header className="admin-page-header">
        <div>
          {roles.isAdmin ? <p className="text-sm text-tinta-suave">{t("T-1410")}</p> : null}
          <h1>{t("T-4929")}</h1>
        </div>
      </header>
      <Panorama roles={roles} term={term} />
      {roles.isAdmin ? (
        <Dashboard personId={roles.actor.personId} termId={term?.id ?? null} />
      ) : null}
    </div>
  );
}
