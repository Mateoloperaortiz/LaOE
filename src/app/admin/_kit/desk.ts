import { cache } from "react";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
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
  deskSection,
  taskDate,
  taskHref,
} from "./desk-items";

// La Mesa (ADR-159 regla 3, tramo O2): lo que le toca al actor, venga del módulo que venga. Lee solo
// de la API pública de cada módulo y no escribe nada: cada elemento lleva a su pantalla de origen, que
// lo resuelve con su orden y su auditoría de siempre. El alcance es el de las pantallas de origen:
// - ADMIN: sus tareas, las solicitudes, las evidencias por revisar, las alertas de todos los comités y
//   los trabajos con error.
// - La dirección de un comité: las excusas de su comité si tiene PERMANENCE, y las alertas de su comité.
// - Quien evalúa un grupo del término: cuántas evaluaciones le faltan.
// - La VP administrativa: los préstamos vencidos y las novedades del inventario que siguen abiertas
//   (ADR-191 reglas 3 y 8).
// - Un cargo de la junta: los avales que le toca decidir (ADR-195 regla 3): la Presidencia, los avales
//   de evento; quien decide por la VP de Gestión Humana, las faltas por avalar (ADR-196).
// La pintan la página de la Mesa y el contador de la barra superior en el mismo pedido; `cache` hace que
// se lea una sola vez.

export const loadDesk = cache(async (): Promise<Desk> => {
  const roles = await requireAdminAreaRoles("/admin/mesa");
  const term = await getCurrentTerm();
  const now = new Date();
  const personId = roles.actor.personId;
  const scope = roles.isAdmin ? null : new Set(roles.committees.map((row) => row.committee.id));
  const inScope = (committeeId: string) => scope === null || scope.has(committeeId);
  const excuseCommittees = roles.committees.filter((row) =>
    row.capabilities.includes("PERMANENCE"),
  );
  const watchesCommittees = roles.isAdmin || roles.committees.length > 0;

  const [
    tasks,
    requests,
    reviews,
    excuses,
    evaluations,
    missing,
    viability,
    deadLetters,
    incidents,
    loans,
    eventAvales,
    pendingFaltas,
    candidacies,
    finance,
    editionReviews,
    contracts,
    creatives,
    materialApprovals,
    spaceRequests,
    scheduleConflicts,
    pendingClosures,
  ] = await Promise.all([
    roles.isAdmin
      ? listTasks({
          q: "",
          status: "OPEN",
          assignee: "mine",
          actorId: personId,
          page: 1,
          pageSize: DESK_ROWS,
        })
      : null,
    roles.isAdmin
      ? listRequests({ status: "PENDING", order: "oldest", page: 1, pageSize: DESK_ROWS })
      : null,
    roles.isAdmin && term ? listPendingReviews(term.id) : [],
    term
      ? Promise.all(
          excuseCommittees.map(async (row) => ({
            committee: row.committee,
            rows: await listPendingExcusesForCommittee(row.committee.id, term.id),
          })),
        )
      : [],
    term ? countPendingFor(personId, term.id) : 0,
    watchesCommittees && term ? listCommitteesMissingRequiredRoles(term.id) : [],
    watchesCommittees && term ? listCommitteeViability(term.id, now) : [],
    roles.isAdmin ? countDeadLetters() : 0,
    roles.managesInventory ? listIncidents(personId) : [],
    roles.managesInventory ? listReservations(personId) : [],
    roles.boardSeats.some((item) => item.seat === "PRESIDENT")
      ? listEventApprovals({ status: "PENDING" })
      : [],
    roles.boardSeats.some((item) => item.seat === "VP_GH") ? listPendingSanctions() : [],
    roles.boardSeats.some((item) => item.seat === "VP_GH") ? pendingCandidacies(now) : [],
    roles.boardSeats.some((item) => item.seat === "VP_FINANCE") ? pendingFinancialApprovals() : [],
    roles.boardSeats.some((item) => item.seat === "VP_FINANCE")
      ? pendingEditionReviews(personId, now)
      : [],
    roles.boardSeats.some((item) => item.seat === "VP_FINANCE" || item.seat === "PRESIDENT")
      ? listContracts({ pendingOnly: true })
      : [],
    roles.boardSeats.some((item) => item.seat === "VP_COMMUNICATIONS")
      ? listCreativeApprovals({ pendingOnly: true })
      : [],
    roles.managesInventory ? listLoanApprovals({ pendingOnly: true }) : [],
    roles.managesInventory ? spaceBookingsFor(personId, true) : [],
    roles.boardSeats.some(({ seat }) => seat === "VP_GH" || seat === "VP_ADMIN")
      ? reportedConflictsFor(personId, true)
      : [],
    // Los seguimientos de macroeventos que ya terminaron y no se cierran (ADR-197 regla 5).
    roles.boardSeats.some((item) => item.seat === "PRESIDENT" && item.as === "HOLDER")
      ? editionsPendingClosure(now)
      : [],
  ]);
  const overdueLoans = loans.filter((row) => row.status === "OUT" && row.overdue);
  const openIncidents = incidents.filter((row) => row.status === "OPEN");

  const viabilityLabels = tLabels("T-2264", VIABILITY_ALERTS);
  const [evaluationOne, evaluationOther] = tList("T-5050");
  const alerts: DeskItem[] = [
    ...missing
      .filter((row) => inScope(row.committee.id))
      .flatMap((row) =>
        row.missing.map((role) => ({
          id: `cargo-${row.committee.id}-${role.roleCode}`,
          title: t("T-2175", { comité: row.committee.name, cargo: role.roleLabel }),
          detail: null,
          href: `/admin/comites/${row.committee.slug}`,
          date: null,
        })),
      ),
    // El cargo obligatorio vacío ya salió arriba, con el nombre del cargo.
    ...viability
      .filter((row) => inScope(row.committeeId))
      .flatMap((row) =>
        row.alerts
          .filter((alert) => alert !== "MISSING_REQUIRED")
          .map((alert) => ({
            id: `viabilidad-${row.committeeId}-${alert}`,
            title: t("T-2261", {
              comité: row.committeeName,
              alerta: viabilityLabels[alert] ?? alert,
            }),
            detail: null,
            href: `/admin/comites/${row.committeeSlug}`,
            date: null,
          })),
      ),
    ...pendingClosures.map((row) => {
      const [porCerrar, faltan] = tList("T-5140");
      return {
        id: `seguimiento-${row.id}`,
        title: (porCerrar ?? "").replace("{edición}", row.label),
        detail: formatCount(row.total - row.delivered, { one: t("T-5503"), other: faltan }),
        href: `/admin/cap/ediciones/${row.id}`,
        date: null,
      };
    }),
    ...(deadLetters > 0
      ? [
          {
            id: "trabajos-con-error",
            title: t("T-1039", { n: deadLetters }),
            detail: null,
            href: "/admin/sistema/jobs",
            date: null,
          },
        ]
      : []),
  ];
  const excuseRows = excuses.flatMap(({ committee, rows }) =>
    rows.map((row) => ({ committee, row })),
  );
  const onlyExcuseCommittee = excuses.length === 1 ? excuses[0]?.committee : undefined;

  return composeDesk([
    ...deskSection(
      "tasks",
      tasks?.total ?? 0,
      (tasks?.rows ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        detail: row.personName ?? row.organizationName,
        href: taskHref(row),
        date: taskDate(row.dueAt, now),
      })),
      "/admin/tareas?status=OPEN&assignee=mine",
    ),
    ...deskSection(
      "avales",
      eventAvales.length +
        pendingFaltas.length +
        candidacies.length +
        editionReviews.length +
        finance.length +
        contracts.length +
        creatives.length +
        materialApprovals.length +
        spaceRequests.length +
        scheduleConflicts.length,
      [
        ...eventAvales.toSorted(byRisk).map((row) => ({
          risk: row.riskLevel,
          id: row.id,
          title: row.title,
          detail: row.committeeName,
          href: `/admin/avales?aval=${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...editionReviews,
        ...finance.map((row) => ({
          id: row.id,
          title: proposalTitle(row.proposal),
          detail: row.committeeName,
          href: `/admin/avales?finanzas=${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...contracts.map((row) => ({
          id: row.id,
          title: row.title,
          detail: row.scopeName,
          href: `/admin/avales?contrato=${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...spaceRequests.map((row) => ({
          id: row.id,
          title: row.name,
          detail: row.scopeLabel,
          href: "/app/coordinacion#" + row.id,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...scheduleConflicts.map((row) => ({
          id: row.id,
          title: row.firstTitle + " · " + row.secondTitle,
          detail: row.attempts,
          href: "/app/coordinacion#" + row.id,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...materialApprovals.map((row) => ({
          id: row.id,
          title: row.title,
          detail: row.scopeLabel,
          href: `/admin/inventario/prestamos#${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...creatives.map((row) => ({
          id: row.id,
          title: row.title,
          detail: row.committeeName,
          href: `/admin/avales?pieza=${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...candidacies.map((row) => ({
          id: row.id,
          title: row.personName,
          detail: [row.roleLabel, row.committeeName].join(" · "),
          href: `/admin/avales?postulacion=${row.id}`,
          date: { kind: "arrived" as const, at: row.requestedAt },
        })),
        ...pendingFaltas.map((row) => ({
          id: row.id,
          title: row.personName,
          detail: [row.kindLabel, row.committeeName].filter(Boolean).join(" · "),
          href: `/admin/avales?falta=${row.id}`,
          date: { kind: "arrived" as const, at: row.createdAt },
        })),
      ],
      "/admin/avales",
    ),
    ...deskSection(
      "requests",
      requests?.total ?? 0,
      (requests?.rows ?? []).map((row) => ({
        id: row.id,
        title: row.personName,
        detail: row.kindLabel,
        href: `/admin/solicitudes?solicitud=${row.id}`,
        date: { kind: "arrived", at: row.createdAt },
      })),
      "/admin/solicitudes",
    ),
    ...deskSection(
      "excuses",
      excuseRows.length,
      excuseRows.map(({ committee, row }) => ({
        id: row.id,
        title: row.personName,
        detail: onlyExcuseCommittee ? row.detail : `${committee.name} · ${row.detail}`,
        href: `/admin/comites/${committee.slug}/permanencia#excusas`,
        date: { kind: "arrived", at: row.createdAt },
      })),
      onlyExcuseCommittee ? `/admin/comites/${onlyExcuseCommittee.slug}/permanencia#excusas` : null,
    ),
    ...deskSection(
      "reviews",
      reviews.length,
      reviews.map((row) => ({
        id: row.participation.id,
        title: row.personName,
        detail: row.challenge.title || null,
        href: "/admin/gamificacion/revision",
        date: { kind: "arrived", at: row.participation.submittedAt },
      })),
      "/admin/gamificacion/revision",
    ),
    ...deskSection(
      "evaluations",
      evaluations,
      [
        {
          id: "evaluaciones",
          title: formatCount(evaluations, { one: evaluationOne, other: evaluationOther }),
          detail: null,
          href: "/admin/permanencia/evaluaciones",
          date: null,
        },
      ],
      "/admin/permanencia/evaluaciones",
    ),
    ...deskSection(
      "inventory",
      overdueLoans.length + openIncidents.length,
      [
        ...overdueLoans.map((row) => ({
          id: row.id,
          title: t("T-5076", { frente: row.scopeLabel }),
          detail: row.collectorName,
          href: `/admin/inventario/prestamos?reserva=${row.id}`,
          date: { kind: "overdue" as const, at: row.endsAt },
        })),
        ...openIncidents.map((row) => ({
          id: row.id,
          title: row.personName,
          detail: row.scopeLabel,
          href: `/admin/inventario/novedades?novedad=${row.id}`,
          date: { kind: "arrived" as const, at: row.createdAt },
        })),
      ],
      "/admin/inventario/prestamos",
    ),
    ...deskSection("alerts", alerts.length, alerts, roles.isAdmin ? "/admin/comites" : null),
  ]);
});
