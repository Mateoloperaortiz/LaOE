import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { t, tList } from "@/shared/copy";
import { adminNavGroups } from "./nav";
import { decidesAs, holdsPresidency } from "./seats";

/** Los destinos propios de quien no es ADMIN: sus comités, sus grupos y lo que le abre su cargo. */
function ownLinksFor(roles: AdminAreaRoles) {
  const [, misGrupos, misEvaluaciones] = tList("T-709");
  return [
    ...roles.committees.flatMap((item) => [
      { href: `/admin/comites/${item.committee.slug}`, label: item.committee.name },
      ...(item.capabilities.includes("PERMANENCE")
        ? [
            {
              href: `/admin/comites/${item.committee.slug}/permanencia`,
              label: tList("T-709")[0].replace("{comité}", item.committee.name),
            },
          ]
        : []),
    ]),
    ...roles.ledGroups.map((item) => ({
      href: `/admin/permanencia/grupos/${item.id}`,
      label: `${misGrupos}: ${item.name}`,
    })),
    ...(roles.evaluatedGroups.length > 0
      ? [{ href: "/admin/permanencia/evaluaciones", label: misEvaluaciones }]
      : []),
    ...(roles.isBoard
      ? [
          { href: "/admin/junta", label: tList("T-708")[5] },
          { href: "/admin/personas/activacion", label: t("T-2128") },
        ]
      : []),
    ...(roles.boardSeats.length > 0
      ? [
          { href: "/admin/avales", label: tList("T-5092")[0] },
          { href: "/admin/calendario/junta", label: tList("T-5115")[0] },
        ]
      : []),
    ...(roles.isCafMember ||
    decidesAs(roles, "VP_FINANCE") ||
    roles.committees.some((item) => item.capabilities.includes("FINANCE"))
      ? [{ href: "/admin/cotizaciones", label: t("T-5660") }]
      : []),
    // Las sanciones de Gestión Humana (ADR-196): quien decide por la VP de GH.
    ...(decidesAs(roles, "VP_GH") ? [{ href: "/admin/faltas", label: tList("T-5099")[0] }] : []),
    // El directorio institucional lo edita la Presidencia.
    ...(holdsPresidency(roles)
      ? [{ href: "/admin/directorio-institucional", label: tList("T-5142")[0] }]
      : []),
    // Los pronósticos del Athletic: quien lidera el Athletic y quien fija el tope.
    ...(roles.leadsAthletic || decidesAs(roles, "VP_GH")
      ? [{ href: "/admin/pronosticos", label: tList("T-5146")[0] }]
      : []),
    // La bitácora del CAP: la Presidencia y el CAP.
    ...(roles.readsCapLog ? [{ href: "/admin/cap", label: tList("T-5130")[0] }] : []),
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
  ];
}

export function operationNavigation(roles: AdminAreaRoles) {
  const { isAdmin } = roles.actor;
  const ownLinks = isAdmin ? [] : ownLinksFor(roles);
  // Solo viajan al cliente los destinos que el actor puede ver.
  return adminNavGroups()
    .map((group, index) => ({
      id: `group-${index}`,
      label: group.label,
      icon: group.icon,
      items: isAdmin
        ? group.items.filter(
            // ADMIN no administra el inventario: es de la VP.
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
