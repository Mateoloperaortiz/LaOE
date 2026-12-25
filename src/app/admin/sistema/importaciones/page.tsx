import type { Metadata } from "next";
import { TableHead } from "@/app/admin/_kit/table";
import { requireAdminActor } from "@/modules/identity";
import { getPeopleByIds, personNameOf } from "@/modules/people";
import { type ImportJobRow, listImportJobs } from "@/modules/system";
import { termCodesById } from "@/modules/terms";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

// Importaciones del roster y ensayos de migración (06-mapa-del-sitio.md): estado y resumen de cada una.

export const metadata: Metadata = { title: t("T-426") };

// Los cuatro grupos de la vista previa, en el orden de T-482.
const IMPORT_GROUPS = ["NEW", "CHANGED", "UNCHANGED", "ERROR"] as const;

const STATUS_INDEX: Record<ImportJobRow["status"], number> = {
  PREVIEW: 0,
  APPLIED: 1,
  DISCARDED: 2,
  FAILED: 3,
};

function summaryCount(summary: Record<string, unknown>, key: string): number {
  const value = summary[key];
  return typeof value === "number" ? value : 0;
}

/** El resumen con las palabras de la vista previa (T-482) o del cierre (T-487). */
function summaryText(job: ImportJobRow): string {
  const { summary } = job;
  if (job.status === "APPLIED") {
    return t("T-487", { n: summaryCount(summary, "created"), m: summaryCount(summary, "updated") });
  }
  const groupLabels = tLabels("T-482", IMPORT_GROUPS);
  return IMPORT_GROUPS.map(
    (key) => `${summaryCount(summary, key)} ${(groupLabels[key] ?? key).toLowerCase()}`,
  ).join(" · ");
}

export default async function ImportsPage() {
  await requireAdminActor("/admin/sistema/importaciones");
  const [jobs, termCode] = await Promise.all([listImportJobs(), termCodesById()]);
  const people = await getPeopleByIds(jobs.map((job) => job.createdById));
  const columns = tList("T-492");
  const estados = tList("T-493");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-lg">{t("T-426")}</h1>
      {jobs.length === 0 ? (
        <p className="text-tinta-suave">{t("T-256")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde">
          <table className="admin-data-table w-full text-left text-sm">
            <TableHead columns={columns} />
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-t border-borde align-top">
                  <td data-label={columns[0]} className="px-3 py-2 font-semibold">
                    {job.type === "ROSTER" ? (
                      <Link href={`/admin/personas/importar?job=${job.id}`}>{job.filename}</Link>
                    ) : (
                      job.filename
                    )}
                  </td>
                  <td data-label={columns[1]} className="px-3 py-2">
                    {job.type}
                  </td>
                  <td data-label={columns[2]} className="px-3 py-2">
                    {job.termId ? (termCode.get(job.termId) ?? "") : ""}
                  </td>
                  <td data-label={columns[3]} className="px-3 py-2">
                    <Insignia
                      background={
                        job.status === "APPLIED"
                          ? "amarillo"
                          : job.status === "PREVIEW"
                            ? "sky"
                            : "paper"
                      }
                    >
                      {estados[STATUS_INDEX[job.status]] ?? job.status}
                    </Insignia>
                  </td>
                  <td data-label={columns[4]} className="px-3 py-2 text-xs">
                    {summaryText(job)}
                  </td>
                  <td data-label={columns[5]} className="px-3 py-2">
                    {formatDateTime(job.createdAt)}
                  </td>
                  <td data-label={columns[6]} className="px-3 py-2">
                    {job.createdById ? personNameOf(people, job.createdById) : t("T-515")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
