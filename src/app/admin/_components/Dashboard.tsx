import type { ReactNode } from "react";
import { listActiveCampaigns } from "@/modules/comms";
import { campaignStatusLabel } from "@/modules/comms/admin";
import { dashboardForAdmin, type TaskRow } from "@/modules/crm";
import { recentSubmissionCounts } from "@/modules/forms";
import { listCommitteeViability, listOccasions } from "@/modules/participation";
import { listCommitteesMissingRequiredRoles } from "@/modules/people";
import { listGroupRefs } from "@/modules/permanence";
import { countDeadLetters, getBackupStatus } from "@/modules/system";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { missingRoleAlerts, viabilityAlerts } from "../_kit/committee-alerts";
import { taskHref } from "../_kit/desk-items";

// El tablero de pendientes de ADMIN (ADR-037), debajo del Panorama.

const OCCASION_ROWS = 6;

function Block({
  id,
  title,
  href,
  children,
}: {
  id: string;
  title: string;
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
          {title}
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

type Pipeline = Awaited<ReturnType<typeof dashboardForAdmin>>["boards"][number];

function Pipelines({ boards }: { boards: Pipeline[] }) {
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
                <Insignia background={stage.open > 0 ? "amarillo" : "sky"}>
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

/** Lo que les falta a los comités, cada cosa con el enlace a su ficha. */
function AlertList({ alerts }: { alerts: ReturnType<typeof viabilityAlerts> }) {
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      {alerts.map(({ id, slug, text }) => (
        <li key={id}>
          <Link href={`/admin/comites/${slug}`}>
            <Insignia background="naranja">{text}</Insignia>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CommitteeAlerts({
  viability,
  missing,
}: {
  viability: Awaited<ReturnType<typeof listCommitteeViability>>;
  missing: Awaited<ReturnType<typeof listCommitteesMissingRequiredRoles>>;
}) {
  return (
    <>
      {viability.length > 0 ? (
        <Block id="viabilidad" title={t("T-2263")} href="/admin/comites">
          <AlertList alerts={viabilityAlerts(viability)} />
        </Block>
      ) : null}
      {missing.length > 0 ? (
        <Block id="cargos" title={t("T-2176")} href="/admin/comites">
          <AlertList alerts={missingRoleAlerts(missing)} />
        </Block>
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
  const [lastBackup, noBackup] = tList("T-1040");
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      <li>
        <Insignia background={deadLetters > 0 ? "naranja" : "sky"}>
          {deadLetters > 0 ? t("T-1039", { n: deadLetters }) : t("T-1045")}
        </Insignia>
      </li>
      <li>
        <Insignia background={backup.ok ? "sky" : "naranja"}>
          {backup.lastRunAt
            ? lastBackup.replace("{fecha}", formatDate(new Date(backup.lastRunAt)))
            : noBackup}
        </Insignia>
      </li>
    </ul>
  );
}

async function loadDashboard(personId: string, termId: string | null) {
  const [crm, submissions, occasions, deadLetters, backup, campaigns, missing, viability] =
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
  const groups = await listGroupRefs(crm.openCalls.map((call) => call.groupId));
  return {
    crm,
    submissions,
    occasions: occasions?.rows ?? [],
    deadLetters,
    backup,
    campaigns,
    missing,
    viability,
    groups,
  };
}

export async function Dashboard({ personId, termId }: { personId: string; termId: string | null }) {
  const { crm, submissions, occasions, campaigns, groups, ...alerts } = await loadDashboard(
    personId,
    termId,
  );
  const [
    mineTitle,
    overdueTitle,
    requestsTitle,
    submissionsTitle,
    pipelinesTitle,
    callsTitle,
    systemTitle,
  ] = tList("T-1033");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Block id="pendientes" title={mineTitle} href="/admin/tareas?status=OPEN&assignee=mine">
        <TaskRows
          empty={t("T-1034")}
          rows={crm.myTasks.rows}
          detail={(row) => row.personName ?? row.organizationName}
        />
      </Block>

      <Block id="vencidas" title={overdueTitle} href="/admin/tareas?status=OPEN">
        <TaskRows
          empty={t("T-1035")}
          rows={crm.overdueTasks.rows}
          detail={(row) => row.assigneeName}
        />
      </Block>

      <Block id="solicitudes" title={requestsTitle} href="/admin/solicitudes">
        <p className="text-display-md">{t("T-1043", { n: crm.pendingRequests })}</p>
      </Block>

      <Block id="respuestas" title={submissionsTitle} href="/admin/formularios">
        <Rows empty={t("T-1036")}>
          {submissions.map((row) => (
            <Row
              key={row.formId}
              href={`/admin/formularios/${row.formId}/respuestas`}
              title={row.title}
            >
              {t("T-1042", { n: row.count })}
            </Row>
          ))}
        </Rows>
      </Block>

      <Block id="pipelines" title={pipelinesTitle} href="/admin/pipelines">
        <Pipelines boards={crm.boards} />
      </Block>

      <Block id="convocatorias" title={callsTitle} href="/admin/convocatorias">
        <Rows empty={t("T-1038")}>
          {crm.openCalls.map((call) => (
            <Row key={call.id} href={`/admin/convocatorias/${call.id}`} title={call.title}>
              {joined(
                groups.get(call.groupId)?.name,
                call.capacity
                  ? t("T-1027", { aceptados: call.accepted, cupo: call.capacity })
                  : null,
                formatDate(call.closesAt),
              )}
            </Row>
          ))}
        </Rows>
      </Block>

      <Block id="ocasiones" title={t("T-672")} href="/admin/ocasiones?status=OPEN">
        <Rows empty={t("T-1044")}>
          {occasions.map((row) => (
            <Row key={row.id} href={`/admin/ocasiones/${row.id}`} title={row.title}>
              {formatDateTime(row.startsAt)}
            </Row>
          ))}
        </Rows>
      </Block>

      <Block id="campanas" title={t("T-1156")} href="/admin/campanas">
        <Rows empty={t("T-1157")}>
          {campaigns.map((row) => (
            <Row key={row.id} href={`/admin/campanas/${row.id}`} title={row.name}>
              {joined(
                campaignStatusLabel(row.status),
                row.scheduledAt && formatDateTime(row.scheduledAt),
                row.status === "SENDING" ? `${row.sentCount} / ${row.totalCount}` : null,
              )}
            </Row>
          ))}
        </Rows>
      </Block>

      <CommitteeAlerts viability={alerts.viability} missing={alerts.missing} />

      <Block id="sistema" title={systemTitle} href="/admin/sistema/jobs">
        <SystemStatus deadLetters={alerts.deadLetters} backup={alerts.backup} />
      </Block>
    </div>
  );
}
