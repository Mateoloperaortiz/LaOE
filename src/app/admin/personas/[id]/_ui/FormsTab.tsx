import type { ReactNode } from "react";
import { listCardsByPerson } from "@/modules/crm";
import { listRegistrationsByPerson, listSubmissionsByPerson } from "@/modules/forms";
import { AdminBlock } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Lo que la persona ha enviado: respuestas, inscripciones a ediciones y tarjetas de pipeline (ADR-037). */
export async function FormsTab({ personId }: { personId: string }) {
  const [submissions, registrations, cards] = await Promise.all([
    listSubmissionsByPerson(personId),
    listRegistrationsByPerson(personId),
    listCardsByPerson(personId),
  ]);
  const [submissionsTitle, registrationsTitle, cardsTitle] = tList("T-944");
  const [noSubmissions, noRegistrations, noCards] = tList("T-945");
  const [registered, cancelled] = tList("T-942");
  return (
    <div className="flex flex-col gap-6">
      <Sent
        title={submissionsTitle}
        empty={noSubmissions}
        rows={submissions.map((row) => ({
          id: row.id,
          name: (
            <Link
              href={`/admin/formularios/${row.formId}/respuestas?ver=${row.id}`}
              className="font-semibold underline"
            >
              {t("T-946", { formulario: row.formTitle })}
            </Link>
          ),
          detail: formatDateTime(row.createdAt),
        }))}
      />
      <Sent
        title={registrationsTitle}
        empty={noRegistrations}
        rows={registrations.map((row) => ({
          id: row.id,
          name: <span className="font-semibold">{row.editionName}</span>,
          detail: `${row.status === "REGISTERED" ? registered : cancelled} · ${formatDateTime(row.createdAt)}`,
        }))}
      />
      <Sent
        title={cardsTitle}
        empty={noCards}
        rows={cards.map((row) => ({
          id: row.id,
          name: (
            <Link
              href={`/admin/pipelines/${row.pipelineId}?tarjeta=${row.id}`}
              className="font-semibold underline"
            >
              {row.pipelineName} · {row.stageName}
            </Link>
          ),
          detail: formatDateTime(row.closedAt ?? row.enteredStageAt),
        }))}
      />
    </div>
  );
}

type SentRow = { id: string; name: ReactNode; detail: string };

function Sent({ title, empty, rows }: { title: string; empty: string; rows: SentRow[] }) {
  return (
    <AdminBlock title={title}>
      {rows.length === 0 ? (
        <p className="text-tinta-suave">{empty}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {row.name}
              <span className="text-tinta-suave">{row.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </AdminBlock>
  );
}
