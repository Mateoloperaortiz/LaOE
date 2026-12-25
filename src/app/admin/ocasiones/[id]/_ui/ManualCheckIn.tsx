import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  type OccasionListRow,
} from "@/modules/participation";
import type { searchMembersByName } from "@/modules/people";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledField } from "../../../_kit/PanelForm";
import { registerAction } from "../actions";

/** Se registra a mano con la ocasión abierta; ADMIN, también ya cerrada. */
export function canRegisterByHand(
  actor: Pick<Actor, "isAdmin">,
  occasion: Pick<OccasionListRow, "status">,
): boolean {
  return occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
}

/** En una asamblea se firman todas las listas o solo una. */
function AttendanceChoice() {
  const extents = tLabels("T-3578", ATTENDANCE_EXTENTS);
  const lists = tLabels("T-3579", ATTENDANCE_LISTS);
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-semibold">{t("T-3577")}</span>
      <select
        name="attendanceChoice"
        defaultValue="FULL"
        aria-describedby="asistencia-ayuda"
        className={inputClass}
      >
        <option value="FULL">{extents.FULL}</option>
        {ATTENDANCE_LISTS.map((list) => (
          <option key={list} value={list}>
            {t("T-3586", { lista: lists[list] })}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Buscar a alguien por su nombre y registrarlo. */
export function ManualCheckIn({
  occasion,
  q,
  results,
}: {
  occasion: OccasionListRow;
  q: string;
  results: Awaited<ReturnType<typeof searchMembersByName>>;
}) {
  const [title, register] = tList("T-598");
  const isAssembly = occasion.kind === "ASSEMBLY";
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-display-md">{title}</h2>
      <ActionForm
        key={q}
        action={`/admin/ocasiones/${occasion.id}`}
        method="get"
        className="flex flex-wrap items-end gap-3"
      >
        <LabeledField label={t("T-599")}>
          <input name="q" defaultValue={q} className={inputClass} />
        </LabeledField>
        <AdminSubmitButton type="submit" className="boton-secundario">
          {t("T-250")}
        </AdminSubmitButton>
      </ActionForm>
      {q ? (
        results.length === 0 ? (
          <p className="text-tinta-suave">{t("T-600")}</p>
        ) : (
          <ul className="flex list-none flex-col gap-2 p-0">
            {results.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borde bg-fondo px-4 py-2"
              >
                <span className="font-semibold">{item.fullName.trim()}</span>
                <ActionForm action={registerAction} className="flex flex-wrap items-end gap-3">
                  <AdminFormBody>
                    <input type="hidden" name="occasionId" value={occasion.id} />
                    <input type="hidden" name="personId" value={item.id} />
                    <input type="hidden" name="back" value="consola" />
                    {isAssembly ? <AttendanceChoice /> : null}
                    <AdminSubmitButton
                      type="submit"
                      className="boton-primario min-h-9 px-4 py-1 text-sm"
                    >
                      {register}
                    </AdminSubmitButton>
                  </AdminFormBody>
                </ActionForm>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {isAssembly ? (
        <p id="asistencia-ayuda" className="max-w-prose text-sm text-tinta-suave">
          {t("T-3587")}
        </p>
      ) : null}
    </section>
  );
}
