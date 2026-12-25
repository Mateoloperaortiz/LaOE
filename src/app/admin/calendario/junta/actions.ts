"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAreaContext } from "@/app/_authz/admin-area";
import { attempt } from "@/app/_lib/action";
import { formRecordId, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  BOARD_CALENDAR_AREAS,
  cancelBoardEventAs,
  createBoardEventAs,
  updateBoardEventAs,
} from "@/modules/people";
import { t } from "@/shared/copy";

// Agendar, cambiar o quitar una fecha del calendario de la junta (ADR-197). El dominio comprueba el
// cargo; la acción lee el formulario y vuelve con lo que pasó.

const PAGE = "/admin/calendario/junta";

async function run(work: () => Promise<unknown>, back: Record<string, string>, result: string) {
  await attempt(withQuery(PAGE, back), work, t("T-260"));
  revalidatePath("/admin/calendario", "layout");
  redirect(withQuery(PAGE, { guardado: result }));
}

export async function saveBoardEventAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext(PAGE);
  const id = formText(formData, "eventId") && formRecordId(formData, "eventId", PAGE);
  const input = {
    title: formText(formData, "title"),
    area: BOARD_CALENDAR_AREAS.find((item) => item === formText(formData, "area")) ?? "BOARD",
    startsAt: formText(formData, "startsAt"),
    endsAt: formText(formData, "endsAt"),
    location: formText(formData, "location"),
    description: formText(formData, "description"),
  };
  await run(
    () => (id ? updateBoardEventAs(actor, id, input) : createBoardEventAs(actor, input)),
    id ? { editar: id } : {},
    "1",
  );
}

export async function cancelBoardEventAction(formData: FormData): Promise<void> {
  const actor = await requireAreaContext(PAGE);
  const id = formRecordId(formData, "eventId", PAGE);
  await run(() => cancelBoardEventAs(actor, id), { editar: id }, "quitado");
}
