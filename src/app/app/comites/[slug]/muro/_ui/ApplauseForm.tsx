import { APPLAUSE_MAX } from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { applaudAction } from "../actions";

export function ApplauseForm({
  slug,
  committeeId,
  mates,
}: {
  slug: string;
  committeeId: string;
  mates: { id: string; name: string }[];
}) {
  const [applaud, toWhom, message] = tList("T-4972");
  return (
    <ActionForm action={applaudAction} className="flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="committeeId" value={committeeId} />
      <div className="flex flex-col gap-1">
        <label htmlFor="aplauso-a-quien" className="text-sm font-semibold">
          {toWhom}
        </label>
        <select
          id="aplauso-a-quien"
          name="toPersonId"
          required
          className="rounded-xl border border-borde bg-fondo px-3 py-2"
        >
          {mates.map((mate) => (
            <option key={mate.id} value={mate.id}>
              {mate.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="aplauso-mensaje" className="text-sm font-semibold">
          {message}
        </label>
        <textarea
          id="aplauso-mensaje"
          name="message"
          required
          minLength={2}
          maxLength={APPLAUSE_MAX}
          rows={2}
          className="rounded-xl border border-borde bg-fondo px-3 py-2"
        />
      </div>
      <AdminSubmitButton type="submit" className="boton-primario self-start">
        {applaud}
      </AdminSubmitButton>
    </ActionForm>
  );
}
