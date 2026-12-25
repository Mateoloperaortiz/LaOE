import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { TableHead } from "@/app/admin/_kit/table";
import { listTasks } from "@/modules/crm";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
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
          <table className="admin-data-table w-full text-left text-sm">
            <TableHead columns={[title, assignee, due, status]}>
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">{t("T-462")}</span>
              </th>
            </TableHead>
            <tbody>
              {tasks.map((item) => (
                <tr key={item.id} className="border-t border-borde">
                  <td data-label={title} className="px-3 py-2 font-semibold">
                    {item.title}
                  </td>
                  <td data-label={assignee} className="px-3 py-2">
                    {item.assigneeName ?? unassigned}
                  </td>
                  <td data-label={due} className="px-3 py-2">
                    {item.dueAt ? formatDateTime(item.dueAt) : "—"}
                  </td>
                  <td data-label={status} className="px-3 py-2">
                    <Insignia background={item.status === "OPEN" ? "amarillo" : "paper"}>
                      {item.status === "OPEN" ? open : done}
                    </Insignia>
                  </td>
                  <td data-label={t("T-462")} className="px-3 py-2 text-right">
                    {item.status === "OPEN" ? (
                      <RecordForm
                        action={completeTaskAction}
                        hidden={{ personId, taskId: item.id }}
                      >
                        <AdminSubmitButton
                          type="submit"
                          className="boton-secundario min-h-8 px-3 py-1 text-xs"
                        >
                          {t("T-462")}
                        </AdminSubmitButton>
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
