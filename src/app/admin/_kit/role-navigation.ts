import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { t, tList } from "@/shared/copy";
import { adminNavGroups } from "./nav";

export function operationNavigation(roles: AdminAreaRoles) {
  const { actor } = roles;
  const junta = tList("T-708")[5];
  const [permanenciaDe, misGrupos, misEvaluaciones] = tList("T-709");
  // Destinos propios de quien no es ADMIN: sus comités, sus grupos, sus evaluaciones y la junta.
  const ownLinks = !actor.isAdmin
    ? [
        ...roles.committees.flatMap((item) => [
          { href: `/admin/comites/${item.committee.slug}`, label: item.committee.name },
          ...(item.capabilities.includes("PERMANENCE")
            ? [
                {
                  href: `/admin/comites/${item.committee.slug}/permanencia`,
                  label:
                    t("T-709", { comité: item.committee.name }).split(" · ")[0] ??
                    permanenciaDe ??
                    "",
                },
              ]
            : []),
        ]),
        ...roles.ledGroups.map((item) => ({
          href: `/admin/permanencia/grupos/${item.id}`,
          label: `${misGrupos ?? ""}: ${item.name}`,
        })),
        ...(roles.evaluatedGroups.length > 0
          ? [{ href: "/admin/permanencia/evaluaciones", label: misEvaluaciones ?? "" }]
          : []),
        ...(roles.isBoard
          ? [
              { href: "/admin/junta", label: junta ?? "" },
              { href: "/admin/personas/activacion", label: t("T-2128") },
            ]
          : []),
        // Los avales que decide por su cargo en la junta (ADR-195 regla 3).
        ...(roles.boardSeats.length > 0
          ? [
              { href: "/admin/avales", label: tList("T-5092")[0] ?? "" },
              // El calendario de la junta (ADR-197 regla 6).
              { href: "/admin/calendario/junta", label: tList("T-5115")[0] ?? "" },
            ]
          : []),
        ...(roles.isCafMember ||
        roles.boardSeats.some((item) => item.seat === "VP_FINANCE") ||
        roles.committees.some((item) => item.capabilities.includes("FINANCE"))
          ? [{ href: "/admin/cotizaciones", label: t("T-5660") }]
          : []),
        // Las sanciones de Gestión Humana (ADR-196 regla 5): quien decide por la VP de GH.
        ...(roles.boardSeats.some((item) => item.seat === "VP_GH")
          ? [{ href: "/admin/faltas", label: tList("T-5099")[0] ?? "" }]
          : []),
        // El directorio institucional lo edita la Presidencia (ADR-197 regla 3).
        ...(roles.boardSeats.some((item) => item.seat === "PRESIDENT" && item.as === "HOLDER")
          ? [{ href: "/admin/directorio-institucional", label: tList("T-5142")[0] ?? "" }]
          : []),
        // Los pronósticos del Athletic (ADR-197 regla 7): quien lidera el Athletic y quien fija el tope.
        ...(roles.leadsAthletic || roles.boardSeats.some((item) => item.seat === "VP_GH")
          ? [{ href: "/admin/pronosticos", label: tList("T-5146")[0] ?? "" }]
          : []),
        // La bitácora del CAP (ADR-197 regla 4): la Presidencia y el CAP.
        ...(roles.readsCapLog ? [{ href: "/admin/cap", label: tList("T-5130")[0] ?? "" }] : []),
        // El inventario (ADR-150 regla 2): solo la VP administrativa vigente.
        ...(roles.managesInventory ? [{ href: "/admin/inventario", label: t("T-4300") }] : []),
        ...(roles.operatesInventory
          ? [{ href: "/admin/inventario/entregas", label: t("T-4301") }]
          : []),
        // The Games (ADR-089): el operador entra a su panel y el juez, a su base.
        ...roles.competitions.map((item) => ({
          href: item.operator
            ? `/admin/the-games/${item.competitionId}`
            : `/admin/the-games/${item.competitionId}/juez`,
          label: item.name,
        })),
      ]
    : [];
  const navGroups = adminNavGroups();
  // Solo viajan al cliente los destinos que el actor puede ver.
  return navGroups
    .map((group, index) => ({
      id: `group-${index}`,
      label: group.label,
      icon: group.icon,
      items: actor.isAdmin
        ? group.items.filter(
            // ADMIN no administra el inventario: es de la VP (ADR-150 regla 2).
            (item) => item.href !== "/admin/inventario" || roles.managesInventory,
          )
        : ownLinks.filter((link) =>
            group.items.some(
              (item) => link.href === item.href || link.href.startsWith(`${item.href}/`),
            ),
          ),
    }))
    .filter((group) => group.items.length > 0);
}
