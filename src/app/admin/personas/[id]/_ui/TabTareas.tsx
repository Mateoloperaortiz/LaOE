import { listTasks } from "@/modules/crm";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { TableHead } from "../../../_kit/table";
import { completeTaskAction } from "../actions";
import { PanelLink } from "./PanelLink";
import { personHref } from "./person";

export async function TabTareas({ personId }: { personId: string }) {
  const { rows: tasks } = await listTasks({ q: "", personId, page: 1, pageSize: 100 });
  const [titulo, responsable, vence, estado] = tList("T-459");
  const [abierta, hecha] = tList("T-460");
  const [, sinAsignar] = tList("T-463");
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
            <TableHead columns={[titulo, responsable, vence, estado]}>
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">{t("T-462")}</span>
              </th>
            </TableHead>
            <tbody>
              {tasks.map((item) => (
                <tr key={item.id} className="border-t border-borde">
                  <td data-label={titulo} className="px-3 py-2 font-semibold">
                    {item.title}
                  </td>
                  <td data-label={responsable} className="px-3 py-2">
                    {item.assigneeName ?? sinAsignar}
                  </td>
                  <td data-label={vence} className="px-3 py-2">
                    {item.dueAt ? formatDateTime(item.dueAt) : "—"}
                  </td>
                  <td data-label={estado} className="px-3 py-2">
                    <Insignia fondo={item.status === "OPEN" ? "amarillo" : "paper"}>
                      {item.status === "OPEN" ? abierta : hecha}
                    </Insignia>
                  </td>
                  <td data-label={t("T-462")} className="px-3 py-2 text-right">
                    {item.status === "OPEN" ? (
                      <ActionForm action={completeTaskAction}>
                        <AdminFormBody>
                          <input type="hidden" name="personId" value={personId} />
                          <input type="hidden" name="taskId" value={item.id} />
                          <AdminSubmitButton
                            type="submit"
                            className="boton-secundario min-h-8 px-3 py-1 text-xs"
                          >
                            {t("T-462")}
                          </AdminSubmitButton>
                        </AdminFormBody>
                      </ActionForm>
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
