import { PanelForm } from "@/app/admin/_kit/PanelForm";
import { t, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { commentTableAction } from "../actions";

/** Lo que GH le comenta al comité sobre su tabla. */
export function CommentPanel({
  comment,
  fields,
  closeHref,
}: {
  comment: string | null;
  fields: Record<string, string>;
  closeHref: string;
}) {
  return (
    <PanelForm
      title={tList("T-715")[6]}
      action={commentTableAction}
      hidden={fields}
      closeHref={closeHref}
      warm
    >
      <label htmlFor="comment" className="eyebrow text-xs">
        {t("T-736")}
      </label>
      <textarea
        id="comment"
        name="comment"
        defaultValue={comment ?? ""}
        rows={4}
        className={inputClass}
      />
    </PanelForm>
  );
}
