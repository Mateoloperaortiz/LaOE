import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { TableHead } from "@/app/admin/_kit/table";
import { listTasks } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { SubmitButton } from "@/shared/ui/SubmitButton";
import { completeTaskAction } from "../actions";
import { PanelLink } from "./PanelLink";
import { personHref } from "./person";

export async function TasksTab({ personId }: { personId: string }) {
  const { rows: tasks } = await listTasks({ q: "", personId, page: 1, pageSize: 100 });
  const [title, assignee, due, status] = tList("T-459");
  const [open, done] = tList("T-460");
  const [, unassigned] = tList("T-463");
  return (
    <div className="flex flex-col gap-4">
      <PanelLink href={personHref(personId, "tareas", { accion: "tarea" })}>
        {tList("T-433")[6]}
      </PanelLink>
      {tasks.length === 0 ? (
        <p className="text-tinta-suave">{t("T-256")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde">
          <table className="admin-data-table text-left">
            <TableHead columns={[title, assignee, due, status]}>
              <th scope="col">
                <span className="sr-only">{t("T-462")}</span>
              </th>
            </TableHead>
            <tbody>
              {tasks.map((item) => (
                <tr key={item.id} className="border-t border-borde">
                  <td data-label={title} className="font-semibold">
                    {item.title}
                  </td>
                  <td data-label={assignee}>{item.assigneeName ?? unassigned}</td>
                  <td data-label={due}>{item.dueAt ? formatDateTime(item.dueAt) : "—"}</td>
                  <td data-label={status}>
                    <Insignia background={item.status === "OPEN" ? "amarillo" : "paper"}>
                      {item.status === "OPEN" ? open : done}
                    </Insignia>
                  </td>
                  <td data-label={t("T-462")} className="text-right">
                    {item.status === "OPEN" ? (
                      <RecordForm
                        action={completeTaskAction}
                        hidden={{ personId, taskId: item.id }}
                      >
                        <SubmitButton className="boton-secundario">{t("T-462")}</SubmitButton>
                      </RecordForm>
                    ) : null}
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
