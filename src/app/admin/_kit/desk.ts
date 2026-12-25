import { cache } from "react";
import { type AdminAreaRoles, requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { listCreativeApprovals } from "@/modules/comms";
import { listPendingExcusesForCommittee, listRequests, listTasks } from "@/modules/crm";
import {
  byRisk,
  listContracts,
  listEventApprovals,
  pendingEditionReviews,
  pendingFinancialApprovals,
  proposalTitle,
} from "@/modules/finance";
import {
  listIncidents,
  listLoanApprovals,
  listReservations,
  spaceBookingsFor,
} from "@/modules/inventory";
import {
  listCommitteeViability,
  listPendingReviews,
  reportedConflictsFor,
  VIABILITY_ALERTS,
} from "@/modules/participation";
import {
  listCommitteesMissingRequiredRoles,
  listPendingSanctions,
  pendingCandidacies,
} from "@/modules/people";
import { countPendingFor, editionsPendingClosure } from "@/modules/permanence";
import { countDeadLetters } from "@/modules/system";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatCount } from "@/shared/ui/list-navigation";
import {
  composeDesk,
  DESK_ROWS,
  type Desk,
  type DeskItem,
  type DeskSection,
  deskSection,
  taskDate,
  taskHref,
} from "./desk-items";
import { decidesAs, holdsPresidency } from "./seats";

// La Mesa (ADR-159): lo que le toca al actor, venga del módulo que venga. Lee solo de la API
// pública de cada módulo y no escribe nada: cada elemento lleva a su pantalla de origen, que lo
// resuelve. El alcance de cada grupo es el de esa pantalla.

type Viewer = {
  roles: AdminAreaRoles;
  term: Awaited<ReturnType<typeof getCurrentTerm>>;
  now: Date;
};

const arrived = (at: Date) => ({ kind: "arrived" as const, at });

async function tasksSection({ roles, now }: Viewer): Promise<DeskSection[]> {
  if (!roles.isAdmin) return [];
  const tasks = await listTasks({
    q: "",
    status: "OPEN",
    assignee: "mine",
    actorId: roles.actor.personId,
    page: 1,
    pageSize: DESK_ROWS,
  });
  return deskSection(
    "tasks",
    tasks.total,
    tasks.rows.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.personName ?? row.organizationName,
      href: taskHref(row),
      date: taskDate(row.dueAt, now),
    })),
    "/admin/tareas?status=OPEN&assignee=mine",
  );
}

async function requestsSection({ roles }: Viewer): Promise<DeskSection[]> {
  if (!roles.isAdmin) return [];
  const requests = await listRequests({
    status: "PENDING",
    order: "oldest",
    page: 1,
    pageSize: DESK_ROWS,
  });
  return deskSection(
    "requests",
    requests.total,
    requests.rows.map((row) => ({
      id: row.id,
      title: row.personName,
      detail: row.kindLabel,
      href: `/admin/solicitudes?solicitud=${row.id}`,
      date: arrived(row.createdAt),
    })),
    "/admin/solicitudes",
  );
}

/** Lo que decide cada cargo de la junta (ADR-195), con los eventos de más riesgo de primeros. */
async function avalesSection({ roles, now }: Viewer): Promise<DeskSection[]> {
  const personId = roles.actor.personId;
  const president = decidesAs(roles, "PRESIDENT");
  const gh = decidesAs(roles, "VP_GH");
  const finance = decidesAs(roles, "VP_FINANCE");
  const [
    events,
    editions,
    budgets,
    contracts,
    spaces,
    conflicts,
    materials,
    creatives,
    candidacies,
    sanctions,
  ] = await Promise.all([
    president ? listEventApprovals({ status: "PENDING" }) : [],
    finance ? pendingEditionReviews(personId, now) : [],
    finance ? pendingFinancialApprovals() : [],
    finance || president ? listContracts({ pendingOnly: true }) : [],
    roles.managesInventory ? spaceBookingsFor(personId, true) : [],
    decidesAs(roles, "VP_GH", "VP_ADMIN") ? reportedConflictsFor(personId, true) : [],
    roles.managesInventory ? listLoanApprovals({ pendingOnly: true }) : [],
    decidesAs(roles, "VP_COMMUNICATIONS") ? listCreativeApprovals({ pendingOnly: true }) : [],
    gh ? pendingCandidacies(now) : [],
    gh ? listPendingSanctions() : [],
  ]);
  const items: DeskItem[] = [
    ...events.toSorted(byRisk).map((row) => ({
      risk: row.riskLevel,
      id: row.id,
      title: row.title,
      detail: row.committeeName,
      href: `/admin/avales?aval=${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...editions,
    ...budgets.map((row) => ({
      id: row.id,
      title: proposalTitle(row.proposal),
      detail: row.committeeName,
      href: `/admin/avales?finanzas=${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...contracts.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.scopeName,
      href: `/admin/avales?contrato=${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...spaces.map((row) => ({
      id: row.id,
      title: row.name,
      detail: row.scopeLabel,
      href: `/app/coordinacion#${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...conflicts.map((row) => ({
      id: row.id,
      title: `${row.firstTitle} · ${row.secondTitle}`,
      detail: row.attempts,
      href: `/app/coordinacion#${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...materials.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.scopeLabel,
      href: `/admin/inventario/prestamos#${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...creatives.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.committeeName,
      href: `/admin/avales?pieza=${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...candidacies.map((row) => ({
      id: row.id,
      title: row.personName,
      detail: [row.roleLabel, row.committeeName].join(" · "),
      href: `/admin/avales?postulacion=${row.id}`,
      date: arrived(row.requestedAt),
    })),
    ...sanctions.map((row) => ({
      id: row.id,
      title: row.personName,
      detail: [row.kindLabel, row.committeeName].filter(Boolean).join(" · "),
      href: `/admin/avales?falta=${row.id}`,
      date: arrived(row.createdAt),
    })),
  ];
  return deskSection("avales", items.length, items, "/admin/avales");
}

/** Las excusas de los comités donde maneja la permanencia; con uno solo, el nombre sobra. */
async function excusesSection({ roles, term }: Viewer): Promise<DeskSection[]> {
  if (!term) return [];
  const committees = roles.committees
    .filter((row) => row.capabilities.includes("PERMANENCE"))
    .map((row) => row.committee);
  const excuses = await Promise.all(
    committees.map(async (committee) => {
      const rows = await listPendingExcusesForCommittee(committee.id, term.id);
      return rows.map((row) => ({ committee, row }));
    }),
  );
  const rows = excuses.flat();
  const only = committees.length === 1 ? committees[0] : undefined;
  return deskSection(
    "excuses",
    rows.length,
    rows.map(({ committee, row }) => ({
      id: row.id,
      title: row.personName,
      detail: only ? row.detail : `${committee.name} · ${row.detail}`,
      href: `/admin/comites/${committee.slug}/permanencia#excusas`,
      date: arrived(row.createdAt),
    })),
    only ? `/admin/comites/${only.slug}/permanencia#excusas` : null,
  );
}

async function reviewsSection({ roles, term }: Viewer): Promise<DeskSection[]> {
  if (!roles.isAdmin || !term) return [];
  const reviews = await listPendingReviews(term.id);
  return deskSection(
    "reviews",
    reviews.length,
    reviews.map((row) => ({
      id: row.participation.id,
      title: row.personName,
      detail: row.challenge.title || null,
      href: "/admin/gamificacion/revision",
      date: arrived(row.participation.submittedAt),
    })),
    "/admin/gamificacion/revision",
  );
}

async function evaluationsSection({ roles, term }: Viewer): Promise<DeskSection[]> {
  if (!term) return [];
  const pending = await countPendingFor(roles.actor.personId, term.id);
  const [one, other] = tList("T-5050");
  const href = "/admin/permanencia/evaluaciones";
  return deskSection(
    "evaluations",
    pending,
    [
      {
        id: "evaluaciones",
        title: formatCount(pending, { one, other }),
        detail: null,
        href,
        date: null,
      },
    ],
    href,
  );
}

/** Los préstamos vencidos y las novedades abiertas, para la VP administrativa (ADR-191). */
async function inventorySection({ roles }: Viewer): Promise<DeskSection[]> {
  if (!roles.managesInventory) return [];
  const [incidents, loans] = await Promise.all([
    listIncidents(roles.actor.personId),
    listReservations(roles.actor.personId),
  ]);
  const items: DeskItem[] = [
    ...loans
      .filter((row) => row.status === "OUT" && row.overdue)
      .map((row) => ({
        id: row.id,
        title: t("T-5076", { frente: row.scopeLabel }),
        detail: row.collectorName,
        href: `/admin/inventario/prestamos?reserva=${row.id}`,
        date: { kind: "overdue" as const, at: row.endsAt },
      })),
    ...incidents
      .filter((row) => row.status === "OPEN")
      .map((row) => ({
        id: row.id,
        title: row.personName,
        detail: row.scopeLabel,
        href: `/admin/inventario/novedades?novedad=${row.id}`,
        date: arrived(row.createdAt),
      })),
  ];
  return deskSection("inventory", items.length, items, "/admin/inventario/prestamos");
}

const alertItem = (id: string, title: string, href: string, detail: string | null = null) => ({
  id,
  title,
  detail,
  href,
  date: null,
});

/** Los cargos obligatorios vacíos y la viabilidad: ADMIN, de todos los comités; los demás, del suyo. */
async function committeeAlerts({ roles, term, now }: Viewer): Promise<DeskItem[]> {
  if (!term || (!roles.isAdmin && roles.committees.length === 0)) return [];
  const [missing, viability] = await Promise.all([
    listCommitteesMissingRequiredRoles(term.id),
    listCommitteeViability(term.id, now),
  ]);
  const own = new Set(roles.committees.map((row) => row.committee.id));
  const inScope = (committeeId: string) => roles.isAdmin || own.has(committeeId);
  const labels = tLabels("T-2264", VIABILITY_ALERTS);
  return [
    ...missing
      .filter((row) => inScope(row.committee.id))
      .flatMap((row) =>
        row.missing.map((role) =>
          alertItem(
            `cargo-${row.committee.id}-${role.roleCode}`,
            t("T-2175", { comité: row.committee.name, cargo: role.roleLabel }),
            `/admin/comites/${row.committee.slug}`,
          ),
        ),
      ),
    ...viability
      .filter((row) => inScope(row.committeeId))
      .flatMap((row) =>
        row.alerts
          // El cargo obligatorio vacío ya salió arriba, con el nombre del cargo.
          .filter((alert) => alert !== "MISSING_REQUIRED")
          .map((alert) =>
            alertItem(
              `viabilidad-${row.committeeId}-${alert}`,
              t("T-2261", { comité: row.committeeName, alerta: labels[alert] ?? alert }),
              `/admin/comites/${row.committeeSlug}`,
            ),
          ),
      ),
  ];
}

/** Los seguimientos de macroeventos que ya terminaron y no se cierran (ADR-197). */
async function closureAlerts({ roles, now }: Viewer): Promise<DeskItem[]> {
  if (!holdsPresidency(roles)) return [];
  const [toClose, missing] = tList("T-5140");
  return (await editionsPendingClosure(now)).map((row) =>
    alertItem(
      `seguimiento-${row.id}`,
      toClose.replace("{edición}", row.label),
      `/admin/cap/ediciones/${row.id}`,
      formatCount(row.total - row.delivered, { one: t("T-5503"), other: missing }),
    ),
  );
}

async function jobAlerts({ roles }: Viewer): Promise<DeskItem[]> {
  const dead = roles.isAdmin ? await countDeadLetters() : 0;
  return dead > 0
    ? [alertItem("trabajos-con-error", t("T-1039", { n: dead }), "/admin/sistema/jobs")]
    : [];
}

async function alertsSection(viewer: Viewer): Promise<DeskSection[]> {
  const alerts = (
    await Promise.all([committeeAlerts(viewer), closureAlerts(viewer), jobAlerts(viewer)])
  ).flat();
  return deskSection(
    "alerts",
    alerts.length,
    alerts,
    viewer.roles.isAdmin ? "/admin/comites" : null,
  );
}

// La piden la página de la Mesa y el contador de la barra superior en el mismo pedido: `cache` hace
// que se lea una sola vez.
export const loadDesk = cache(async (): Promise<Desk> => {
  const roles = await requireAdminAreaRoles("/admin/mesa");
  const viewer = { roles, term: await getCurrentTerm(), now: new Date() };
  const sections = await Promise.all([
    tasksSection(viewer),
    avalesSection(viewer),
    requestsSection(viewer),
    excusesSection(viewer),
    reviewsSection(viewer),
    evaluationsSection(viewer),
    inventorySection(viewer),
    alertsSection(viewer),
  ]);
  return composeDesk(sections.flat());
});
