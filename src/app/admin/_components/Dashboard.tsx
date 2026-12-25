import type { ReactNode } from "react";
import { taskHref } from "@/app/admin/_kit/desk-items";
import { listActiveCampaigns } from "@/modules/comms";
import { campaignStatusLabel } from "@/modules/comms/admin";
import { dashboardForAdmin, type TaskRow } from "@/modules/crm";
import { recentSubmissionCounts } from "@/modules/forms";
import { listCommitteeViability, listOccasions, VIABILITY_ALERTS } from "@/modules/participation";
import { listCommitteesMissingRequiredRoles } from "@/modules/people";
import { listGroupRefs } from "@/modules/permanence";
import { countDeadLetters, getBackupStatus } from "@/modules/system";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

// El tablero de pendientes de ADMIN (ADR-037), debajo del Panorama.

const OCCASION_ROWS = 6;

function Bloque({
  id,
  titulo,
  href,
  children,
}: {
  id: string;
  titulo: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={id} className="text-titulo-md">
          {titulo}
        </h2>
        <Link href={href} className="text-sm underline">
          {t("T-1041")}
        </Link>
      </div>
      {children}
    </section>
  );
}

/** Las filas de un bloque, o la frase de que no hay ninguna. */
function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length === 0 ? (
    <p className="text-tinta-suave">{empty}</p>
  ) : (
    <ul className="flex list-none flex-col gap-2 p-0">{children}</ul>
  );
}

function Row({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <Link href={href} className="font-semibold">
        {title}
      </Link>
      <span className="text-sm text-tinta-suave">{children}</span>
    </li>
  );
}

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

function TaskRows({
  empty,
  rows,
  detail,
}: {
  empty: string;
  rows: TaskRow[];
  detail: (row: TaskRow) => string | null;
}) {
  return (
    <Rows empty={empty}>
      {rows.map((row) => (
        <Row key={row.id} href={taskHref(row)} title={row.title}>
          {joined(detail(row), row.dueAt && formatDate(row.dueAt))}
        </Row>
      ))}
    </Rows>
  );
}

function Pipelines({ boards }: { boards: Dashboard["boards"] }) {
  if (boards.length === 0) return <p className="text-tinta-suave">{t("T-1037")}</p>;
  return (
    <ul className="flex list-none flex-col gap-3 p-0">
      {boards.map((board) => (
        <li key={board.pipelineId} className="flex flex-col gap-1">
          <Link href={`/admin/pipelines/${board.pipelineId}`} className="font-semibold">
            {board.name}
          </Link>
          <ul className="flex list-none flex-wrap gap-2 p-0">
            {board.stages.map((stage) => (
              <li key={stage.name}>
                <Insignia fondo={stage.open > 0 ? "amarillo" : "sky"}>
                  {stage.name} · {stage.open}
                </Insignia>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Lo que le falta a un comité, con el enlace a su ficha. */
function CommitteeAlert({ slug, children }: { slug: string; children: ReactNode }) {
  return (
    <li>
      <Link href={`/admin/comites/${slug}`}>
        <Insignia fondo="naranja">{children}</Insignia>
      </Link>
    </li>
  );
}

function CommitteeAlerts({
  viability,
  missing,
}: {
  viability: Awaited<ReturnType<typeof listCommitteeViability>>;
  missing: Awaited<ReturnType<typeof listCommitteesMissingRequiredRoles>>;
}) {
  const viabilityLabels = tLabels("T-2264", VIABILITY_ALERTS);
  return (
    <>
      {viability.length > 0 ? (
        <Bloque id="viabilidad" titulo={t("T-2263")} href="/admin/comites">
          <ul className="flex list-none flex-col gap-2 p-0">
            {viability.flatMap((row) =>
              row.alerts
                .filter((alert) => alert !== "MISSING_REQUIRED")
                .map((alert) => (
                  <CommitteeAlert key={`${row.committeeId}-${alert}`} slug={row.committeeSlug}>
                    {t("T-2261", {
                      comité: row.committeeName,
                      alerta: viabilityLabels[alert] ?? alert,
                    })}
                  </CommitteeAlert>
                )),
            )}
          </ul>
        </Bloque>
      ) : null}
      {missing.length > 0 ? (
        <Bloque id="cargos" titulo={t("T-2176")} href="/admin/comites">
          <ul className="flex list-none flex-col gap-2 p-0">
            {missing.flatMap((row) =>
              row.missing.map((role) => (
                <CommitteeAlert
                  key={`${row.committee.id}-${role.roleCode}`}
                  slug={row.committee.slug}
                >
                  {t("T-2175", { comité: row.committee.name, cargo: role.roleLabel })}
                </CommitteeAlert>
              )),
            )}
          </ul>
        </Bloque>
      ) : null}
    </>
  );
}

function SystemStatus({
  deadLetters,
  backup,
}: {
  deadLetters: number;
  backup: Awaited<ReturnType<typeof getBackupStatus>>;
}) {
  const [conCopia, sinCopias] = tList("T-1040");
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      <li>
        <Insignia fondo={deadLetters > 0 ? "naranja" : "sky"}>
          {deadLetters > 0 ? t("T-1039", { n: deadLetters }) : t("T-1045")}
        </Insignia>
      </li>
      <li>
        <Insignia fondo={backup.ok ? "sky" : "naranja"}>
          {backup.lastRunAt
            ? conCopia.replace("{fecha}", formatDate(new Date(backup.lastRunAt)))
            : sinCopias}
        </Insignia>
      </li>
    </ul>
  );
}

type Dashboard = Awaited<ReturnType<typeof dashboardForAdmin>>;

async function loadDashboard(personId: string, termId: string | null) {
  const [tablero, respuestas, ocasiones, deadLetters, backup, campanas, missing, viability] =
    await Promise.all([
      dashboardForAdmin(personId, termId),
      recentSubmissionCounts(7),
      termId
        ? listOccasions({
            q: "",
            termId,
            status: "OPEN",
            order: "asc",
            page: 1,
            pageSize: OCCASION_ROWS,
          })
        : null,
      countDeadLetters(),
      getBackupStatus(),
      listActiveCampaigns(),
      termId ? listCommitteesMissingRequiredRoles(termId) : [],
      termId ? listCommitteeViability(termId) : [],
    ]);
  const grupos = await listGroupRefs(tablero.openCalls.map((call) => call.groupId));
  return {
    tablero,
    respuestas,
    ocasiones: ocasiones?.rows ?? [],
    deadLetters,
    backup,
    campanas,
    missing,
    viability,
    grupos,
  };
}

export async function Dashboard({ personId, termId }: { personId: string; termId: string | null }) {
  const { tablero, respuestas, ocasiones, campanas, grupos, ...alerts } = await loadDashboard(
    personId,
    termId,
  );
  const [bPendientes, bVencidas, bSolicitudes, bRespuestas, bPipelines, bConvocatorias, bSistema] =
    tList("T-1033");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Bloque id="pendientes" titulo={bPendientes} href="/admin/tareas?status=OPEN&assignee=mine">
        <TaskRows
          empty={t("T-1034")}
          rows={tablero.myTasks.rows}
          detail={(row) => row.personName ?? row.organizationName}
        />
      </Bloque>

      <Bloque id="vencidas" titulo={bVencidas} href="/admin/tareas?status=OPEN">
        <TaskRows
          empty={t("T-1035")}
          rows={tablero.overdueTasks.rows}
          detail={(row) => row.assigneeName}
        />
      </Bloque>

      <Bloque id="solicitudes" titulo={bSolicitudes} href="/admin/solicitudes">
        <p className="text-display-md">{t("T-1043", { n: tablero.pendingRequests })}</p>
      </Bloque>

      <Bloque id="respuestas" titulo={bRespuestas} href="/admin/formularios">
        <Rows empty={t("T-1036")}>
          {respuestas.map((row) => (
            <Row
              key={row.formId}
              href={`/admin/formularios/${row.formId}/respuestas`}
              title={row.title}
            >
              {t("T-1042", { n: row.count })}
            </Row>
          ))}
        </Rows>
      </Bloque>

      <Bloque id="pipelines" titulo={bPipelines} href="/admin/pipelines">
        <Pipelines boards={tablero.boards} />
      </Bloque>

      <Bloque id="convocatorias" titulo={bConvocatorias} href="/admin/convocatorias">
        <Rows empty={t("T-1038")}>
          {tablero.openCalls.map((call) => (
            <Row key={call.id} href={`/admin/convocatorias/${call.id}`} title={call.title}>
              {joined(
                grupos.get(call.groupId)?.name,
                call.capacity
                  ? t("T-1027", { aceptados: call.accepted, cupo: call.capacity })
                  : null,
                formatDate(call.closesAt),
              )}
            </Row>
          ))}
        </Rows>
      </Bloque>

      <Bloque id="ocasiones" titulo={t("T-672")} href="/admin/ocasiones?status=OPEN">
        <Rows empty={t("T-1044")}>
          {ocasiones.map((row) => (
            <Row key={row.id} href={`/admin/ocasiones/${row.id}`} title={row.title}>
              {formatDateTime(row.startsAt)}
            </Row>
          ))}
        </Rows>
      </Bloque>

      <Bloque id="campanas" titulo={t("T-1156")} href="/admin/campanas">
        <Rows empty={t("T-1157")}>
          {campanas.map((row) => (
            <Row key={row.id} href={`/admin/campanas/${row.id}`} title={row.name}>
              {joined(
                campaignStatusLabel(row.status),
                row.scheduledAt && formatDateTime(row.scheduledAt),
                row.status === "SENDING" ? `${row.sentCount} / ${row.totalCount}` : null,
              )}
            </Row>
          ))}
        </Rows>
      </Bloque>

      <CommitteeAlerts viability={alerts.viability} missing={alerts.missing} />

      <Bloque id="sistema" titulo={bSistema} href="/admin/sistema/jobs">
        <SystemStatus deadLetters={alerts.deadLetters} backup={alerts.backup} />
      </Bloque>
    </div>
  );
}
