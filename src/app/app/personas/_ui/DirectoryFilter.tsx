import type { listInternalCommittees } from "@/modules/people";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { controlClass } from "@/shared/ui/field-class";
import { LabeledControl } from "@/shared/ui/LabeledField";

export function DirectoryFilter({
  q,
  committeeId,
  committees,
}: {
  q: string;
  committeeId: string;
  committees: Awaited<ReturnType<typeof listInternalCommittees>>;
}) {
  return (
    <ActionForm key={JSON.stringify([q, committeeId])} method="get" className="member-filter">
      <LabeledControl id="q" label={t("T-071")}>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          className={`w-72 max-w-full ${controlClass}`}
        />
      </LabeledControl>
      <LabeledControl id="comite" label={t("T-372")}>
        <select id="comite" name="comite" defaultValue={committeeId} className={controlClass}>
          <option value="">{t("T-373")}</option>
          {committees.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </LabeledControl>
      <button type="submit" className="boton-secundario">
        {t("T-250")}
      </button>
      {q || committeeId ? <Link href="/app/personas">{t("T-1680")}</Link> : null}
    </ActionForm>
  );
}
