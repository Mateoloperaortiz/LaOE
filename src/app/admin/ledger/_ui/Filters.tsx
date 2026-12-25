import { POINT_ENTRY_KINDS } from "@/modules/participation";
import type { searchPeople } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledField } from "@/shared/ui/LabeledField";

export type LedgerQuery = { q: string; personId: string; termId: string; kind: string };
export type Term = { id: string; code: string };
export type HrefFor = (extra: Record<string, string>) => string;

export function Filters({
  query: { q, personId, termId, kind },
  terms,
}: {
  query: LedgerQuery;
  terms: Term[];
}) {
  const kindLabels = tLabels("T-085", POINT_ENTRY_KINDS);
  const [person, semester, movement] = tList("T-624");
  return (
    <ActionForm
      key={JSON.stringify([q, termId, kind])}
      action="/admin/ledger"
      method="get"
      className="flex flex-wrap items-end gap-3"
    >
      <LabeledField label={person}>
        <input name="q" defaultValue={q} className={inputClass} placeholder={t("T-264")} />
      </LabeledField>
      <LabeledField label={semester}>
        <select name="termId" defaultValue={termId} className={inputClass}>
          <option value="">—</option>
          {terms.map((item) => (
            <option key={item.id} value={item.id}>
              {item.code}
            </option>
          ))}
        </select>
      </LabeledField>
      <LabeledField label={movement}>
        <select name="kind" defaultValue={kind} className={inputClass}>
          <option value="">—</option>
          {POINT_ENTRY_KINDS.map((value) => (
            <option key={value} value={value}>
              {kindLabels[value] ?? value}
            </option>
          ))}
        </select>
      </LabeledField>
      {personId ? <input type="hidden" name="personId" value={personId} /> : null}
      <AdminSubmitButton type="submit" className="boton-secundario">
        {t("T-250")}
      </AdminSubmitButton>
    </ActionForm>
  );
}

/** Las personas que encontró la búsqueda: se elige una para ver sus movimientos o ajustarla. */
export function PersonMatches({
  people,
  hrefFor,
}: {
  people: Awaited<ReturnType<typeof searchPeople>>;
  hrefFor: HrefFor;
}) {
  if (people.length === 0) return <p className="text-tinta-suave">{t("T-256")}</p>;
  return (
    <ul className="flex list-none flex-wrap gap-2 p-0">
      {people.map((item) => (
        <li
          key={item.id}
          className="flex items-center gap-2 rounded-full border border-borde px-3 py-1 text-sm"
        >
          <Link href={hrefFor({ personId: item.id })} className="font-semibold">
            {item.fullName.trim()}
          </Link>
          <Link href={hrefFor({ personId: item.id, accion: "ajustar" })} className="underline">
            {t("T-625")}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** La persona elegida, para ajustarla o abrir su ficha. */
export function SelectedPerson({
  id,
  name,
  hrefFor,
}: {
  id: string;
  name: string;
  hrefFor: HrefFor;
}) {
  return (
    <p className="flex flex-wrap items-center gap-3">
      <span className="font-semibold">{name}</span>
      <Link
        href={hrefFor({ accion: "ajustar" })}
        className="boton-primario min-h-9 px-4 py-1 text-sm"
      >
        {t("T-625")}
      </Link>
      <Link href={`/admin/personas/${id}?pestana=participacion`} className="text-sm underline">
        {tList("T-432")[3]}
      </Link>
    </p>
  );
}
