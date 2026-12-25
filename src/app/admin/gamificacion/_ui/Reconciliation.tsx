import { type listReconciliationRuns, reconciliationReport } from "@/modules/participation";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { resumeReconciliationAction, startReconciliationAction } from "../actions";
import { HeaderCells } from "./HeaderCells";

type Run = Awaited<ReturnType<typeof listReconciliationRuns>>[number];

function statusLabel(run: Run): string {
  const [running, done, failed] = tList("T-2559");
  if (run.status === "RUNNING") return running;
  return run.status === "DONE" ? done : failed;
}

function modeLabel(run: Run): string {
  const [dryRun, apply] = tList("T-2590");
  return run.mode === "DRY_RUN" ? dryRun : apply;
}

function runCounts(run: Run): string {
  return t("T-2560", {
    procesadas: run.processed,
    desbloqueadas: run.unlocked,
    revocadas: run.revoked,
  });
}

function ApplyPanel() {
  const apply = tList("T-2558")[1];
  return (
    <ResourcePanel title={apply} closeHref="/admin/gamificacion" closeLabel={t("T-291")}>
      <ActionForm action={startReconciliationAction} className="flex flex-col gap-4">
        <AdminFormBody>
          <input type="hidden" name="mode" value="APPLY" />
          <p>{t("T-2591")}</p>
          <div className="flex items-center gap-3">
            <AdminSubmitButton type="submit" className="boton-calido">
              {apply}
            </AdminSubmitButton>
            <Link href="/admin/gamificacion" className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </ResourcePanel>
  );
}

function RunsTable({ runs }: { runs: readonly Run[] }) {
  const columns = tList("T-2589");
  return (
    <div className="flex flex-col gap-3">
      <h3 className="eyebrow text-xs">{t("T-2588")}</h3>
      <div className="overflow-x-auto">
        <table className="admin-data-table w-full text-sm">
          <thead>
            <tr className="text-left">
              <HeaderCells columns={columns} />
              <th scope="col" className="eyebrow py-2 pr-4 text-xs">
                <span className="sr-only">{tList("T-2558")[0]}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id} className="border-borde border-t">
                <td data-label={columns[0]} className="py-2 pr-4">
                  <Link href={`/admin/gamificacion?corrida=${run.id}`} className="underline">
                    {modeLabel(run)}
                  </Link>
                </td>
                <td data-label={columns[1]} className="py-2 pr-4">
                  {statusLabel(run)}
                </td>
                <td data-label={columns[2]} className="py-2 pr-4 tabular-nums">
                  {run.processed}
                </td>
                <td data-label={columns[3]} className="py-2 pr-4 tabular-nums">
                  {run.unlocked}
                </td>
                <td data-label={columns[4]} className="py-2 pr-4 tabular-nums">
                  {run.revoked}
                </td>
                <td data-label={columns[5]} className="py-2 pr-4">
                  {formatDateTime(run.startedAt)}
                </td>
                <td data-label={columns[6]} className="py-2 pr-4">
                  {run.finishedAt ? formatDateTime(run.finishedAt) : "—"}
                </td>
                <td className="py-2 pr-4">
                  {run.status === "FAILED" ? (
                    <ActionForm action={resumeReconciliationAction}>
                      <input type="hidden" name="runId" value={run.id} />
                      <AdminSubmitButton
                        type="submit"
                        className="boton-secundario min-h-8 px-3 py-1 text-sm"
                      >
                        {t("T-2587")}
                      </AdminSubmitButton>
                    </ActionForm>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RunReport({ run }: { run: Run }) {
  const { sample } = reconciliationReport(run);
  const exportColumns = tList("T-2571");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-borde bg-fondo p-4 text-sm">
      <p className="font-semibold">
        {modeLabel(run)}
        {" · "}
        {statusLabel(run)}
        {" · "}
        {runCounts(run)}
      </p>
      {run.error ? (
        <p role="alert" className="text-oe-orange">
          {t("T-2593", { mensaje: run.error })}
        </p>
      ) : null}
      {sample.length > 0 ? (
        <ul className="flex list-none flex-col gap-1 p-0">
          {sample.map((item, index) => (
            <li key={`${item.personId}-${item.code}-${item.level}-${index}`}>
              {item.code} · {item.level} ·{" "}
              {item.action === "UNLOCK" ? exportColumns[4] : exportColumns[6]}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Conciliación histórica: simular, aplicar tras confirmar y las últimas corridas. */
export function Reconciliation({
  runs,
  selected,
  confirming,
  error,
}: {
  runs: readonly Run[];
  selected: Run | null;
  confirming: boolean;
  error: string;
}) {
  const running = runs.some((run) => run.status === "RUNNING");
  const latest = runs[0];
  const [simulate, apply] = tList("T-2558");
  return (
    <section aria-labelledby="conciliacion" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="conciliacion" className="text-display-md">
          {t("T-2556")}
        </h2>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-2557")}</p>
        <ErrorNotice>{error}</ErrorNotice>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ActionForm action={startReconciliationAction}>
          <input type="hidden" name="mode" value="DRY_RUN" />
          <AdminSubmitButton type="submit" disabled={running} className="boton-secundario">
            {simulate}
          </AdminSubmitButton>
        </ActionForm>
        {running ? (
          <span className="boton-calido pointer-events-none opacity-50" aria-disabled="true">
            {apply}
          </span>
        ) : (
          <Link href="/admin/gamificacion?accion=aplicar" className="boton-calido">
            {apply}
          </Link>
        )}
        {running ? <p className="text-sm text-tinta-suave">{t("T-2561")}</p> : null}
      </div>

      {confirming && !running ? <ApplyPanel /> : null}

      {latest ? (
        <p className="text-sm">
          <span className="font-semibold">{statusLabel(latest)}</span>
          {" · "}
          {runCounts(latest)}
        </p>
      ) : null}

      {runs.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2592")}</p>
      ) : (
        <RunsTable runs={runs} />
      )}

      {selected ? <RunReport run={selected} /> : null}
    </section>
  );
}
