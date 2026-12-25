import type { Metadata } from "next";
import { RecordButton } from "@/app/admin/_kit/RecordForm";
import { TableHead } from "@/app/admin/_kit/table";
import { requireAdminActor } from "@/modules/identity";
import { listOutbox, type OutboxRow } from "@/modules/system";
import { BarraTitulo, Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { retryOutboxAction } from "./actions";

export const metadata: Metadata = { title: t("T-241") };

function OutboxTable({ rows, retry }: { rows: OutboxRow[]; retry: boolean }) {
  const [
    eventLabel,
    attemptsLabel,
    nextAttemptLabel,
    lastErrorLabel,
    processedLabel,
    createdLabel,
  ] = tList("T-246");
  if (rows.length === 0) {
    return <p className="text-tinta-suave">{t("T-247")}</p>;
  }
  const detailLabel = retry ? lastErrorLabel : nextAttemptLabel;
  const dateLabel = retry ? createdLabel : processedLabel;
  return (
    <div className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde">
      <table className="admin-data-table w-full text-left text-sm">
        <TableHead columns={[eventLabel, attemptsLabel, detailLabel, dateLabel]}>
          {retry ? (
            <th scope="col" className="px-3 py-2">
              <span className="sr-only">{t("T-245")}</span>
            </th>
          ) : null}
        </TableHead>
        <tbody>
          {rows.map((row) => {
            const dedupeKey = row.dedupeKey ?? row.takenDedupeKey;
            const date = retry ? row.createdAt : row.processedAt;
            return (
              <tr key={row.id} className="border-t border-borde align-top">
                <td data-label={eventLabel} className="px-3 py-2">
                  <code className="font-semibold">{row.eventType}</code>
                  {dedupeKey ? <div className="text-xs text-tinta-suave">{dedupeKey}</div> : null}
                </td>
                <td data-label={attemptsLabel} className="px-3 py-2">
                  {row.attempts}
                </td>
                <td data-label={detailLabel} className="max-w-xs px-3 py-2 text-xs">
                  {retry ? (row.lastError ?? "") : formatDateTime(row.nextAttemptAt)}
                </td>
                <td data-label={dateLabel} className="px-3 py-2">
                  {date ? formatDateTime(date) : ""}
                </td>
                {retry ? (
                  <td data-label={t("T-245")} className="px-3 py-2 text-right">
                    <RecordButton
                      action={retryOutboxAction}
                      hidden={{ id: row.id }}
                      className="boton-secundario min-h-9 px-4 py-1 text-sm"
                    >
                      {t("T-245")}
                    </RecordButton>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function JobsPage() {
  await requireAdminActor("/admin/sistema/jobs");
  const [pending, dead, done] = await Promise.all([
    listOutbox("pending"),
    listOutbox("dead"),
    listOutbox("done", 30),
  ]);
  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-display-lg">{t("T-241")}</h1>
      <section className="flex flex-col gap-4">
        <BarraTitulo color="azul" level="h2" className="self-start text-display-md">
          {t("T-242")} <Insignia background="azul">{pending.length}</Insignia>
        </BarraTitulo>
        <OutboxTable rows={pending} retry={false} />
      </section>
      <section className="flex flex-col gap-4">
        <BarraTitulo color="naranja" level="h2" className="self-start text-display-md">
          {t("T-244")} <Insignia background="naranja">{dead.length}</Insignia>
        </BarraTitulo>
        <OutboxTable rows={dead} retry={true} />
      </section>
      <section className="flex flex-col gap-4">
        <BarraTitulo color="sky" level="h2" className="self-start text-display-md">
          {t("T-243")}
        </BarraTitulo>
        <OutboxTable rows={done} retry={false} />
      </section>
    </div>
  );
}
