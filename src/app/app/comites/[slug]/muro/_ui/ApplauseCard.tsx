import type { listCommitteeApplause } from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { deleteApplauseAction } from "../actions";

export function ApplauseCard({
  applause,
  slug,
  own,
}: {
  applause: Awaited<ReturnType<typeof listCommitteeApplause>>[number];
  slug: string;
  own: boolean;
}) {
  return (
    <li className="flex flex-col gap-1 rounded-tarjeta bg-superficie p-4">
      <span className="font-semibold">
        {t("T-4973", { de: applause.fromName, a: applause.toName })}
      </span>
      <span>{applause.message}</span>
      <span className="text-secundario text-tinta-secundaria">
        {formatDateTime(applause.createdAt)}
      </span>
      {own ? (
        <ActionForm action={deleteApplauseAction}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="id" value={applause.id} />
          <AdminSubmitButton type="submit" className="boton-secundario min-h-9 px-3 py-1 text-sm">
            {tList("T-4972")[7]}
          </AdminSubmitButton>
        </ActionForm>
      ) : null}
    </li>
  );
}
