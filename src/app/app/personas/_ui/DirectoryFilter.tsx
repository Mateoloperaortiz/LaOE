import type { listInternalCommittees } from "@/modules/people";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { controlClass } from "@/shared/ui/field-class";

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
      <div className="flex flex-col gap-1">
        <label htmlFor="q" className="eyebrow text-xs">
          {t("T-071")}
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          className="w-72 max-w-full rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-tinta focus:border-titulo focus:outline-none"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="comite" className="eyebrow text-xs">
          {t("T-372")}
        </label>
        <select id="comite" name="comite" defaultValue={committeeId} className={controlClass}>
          <option value="">{t("T-373")}</option>
          {committees.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="boton-secundario">
        {t("T-250")}
      </button>
      {q || committeeId ? <Link href="/app/personas">{t("T-1680")}</Link> : null}
    </ActionForm>
  );
}
