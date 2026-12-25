import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs, holdsPresidency } from "@/app/_authz/seats";
import { t, tList } from "@/shared/copy";
import { adminNavGroups } from "./nav";

interface OwnLink {
  href: string;
  label: string;
}

/** Los comités y los grupos de quien no es ADMIN. */
function scopeLinks(roles: AdminAreaRoles): OwnLink[] {
  const [, myGroups, myEvaluations] = tList("T-709");
  const links: OwnLink[] = [];
  for (const { committee, capabilities } of roles.committees) {
    const href = `/admin/comites/${committee.slug}`;
    links.push({ href, label: committee.name });
    if (capabilities.includes("PERMANENCE")) {
      const [label = ""] = t("T-709", { comité: committee.name }).split(" · ");
      links.push({ href: `${href}/permanencia`, label });
    }
  }
  for (const group of roles.ledGroups) {
    links.push({
      href: `/admin/permanencia/grupos/${group.id}`,
      label: `${myGroups}: ${group.name}`,
    });
  }
  if (roles.evaluatedGroups.length > 0) {
    links.push({ href: "/admin/permanencia/evaluaciones", label: myEvaluations });
  }
  return links;
}

/** Lo que le abre su cargo en la junta, en un comité de trabajo o en The Games. */
function dutyLinks(roles: AdminAreaRoles): OwnLink[] {
  const links: OwnLink[] = [];
  if (roles.isBoard) {
    links.push(
      { href: "/admin/junta", label: tList("T-708")[5] },
      { href: "/admin/personas/activacion", label: t("T-2128") },
    );
  }
  if (roles.boardSeats.length > 0) {
    links.push(
      { href: "/admin/avales", label: tList("T-5092")[0] },
      { href: "/admin/calendario/junta", label: tList("T-5115")[0] },
    );
  }
  if (
    roles.isCafMember ||
    decidesAs(roles, "VP_FINANCE") ||
    roles.committees.some((item) => item.capabilities.includes("FINANCE"))
  ) {
    links.push({ href: "/admin/cotizaciones", label: t("T-5660") });
  }
  // Las sanciones de Gestión Humana (ADR-196): quien decide por la VP de GH.
  if (decidesAs(roles, "VP_GH")) {
    links.push({ href: "/admin/faltas", label: tList("T-5099")[0] });
  }
  // El directorio institucional lo edita la Presidencia.
  if (holdsPresidency(roles)) {
    links.push({ href: "/admin/directorio-institucional", label: tList("T-5142")[0] });
  }
  // Los pronósticos del Athletic: quien lidera el Athletic y quien fija el tope.
  if (roles.leadsAthletic || decidesAs(roles, "VP_GH")) {
    links.push({ href: "/admin/pronosticos", label: tList("T-5146")[0] });
  }
  // La bitácora del CAP: la Presidencia y el CAP.
  if (roles.readsCapLog) links.push({ href: "/admin/cap", label: tList("T-5130")[0] });
  if (roles.managesInventory) links.push({ href: "/admin/inventario", label: t("T-4300") });
  if (roles.operatesInventory) {
    links.push({ href: "/admin/inventario/entregas", label: t("T-4301") });
  }
  // The Games (ADR-089): el operador entra a su panel y el juez, a su base.
  for (const { competitionId, operator, name } of roles.competitions) {
    const href = `/admin/the-games/${competitionId}`;
    links.push({ href: operator ? href : `${href}/juez`, label: name });
  }
  return links;
}

export function operationNavigation(roles: AdminAreaRoles) {
  const { isAdmin } = roles.actor;
  const ownLinks = isAdmin ? [] : [...scopeLinks(roles), ...dutyLinks(roles)];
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
