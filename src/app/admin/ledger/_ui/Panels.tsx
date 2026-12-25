import { t, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledField, PanelForm, ReasonField } from "../../_kit/PanelForm";
import { adjustAction, reverseAction } from "../actions";
import type { Entry } from "./EntriesTable";
import type { Term } from "./Filters";

/** El ajuste de puntos con motivo, solo en semestres con los puntos abiertos. */
export function AdjustPanel({
  person,
  termId,
  openTerms,
  back,
}: {
  person: { id: string; name: string };
  termId: string;
  openTerms: Term[];
  back: string;
}) {
  const [personLabel, semester, points, reason] = tList("T-626");
  return (
    <PanelForm
      title={t("T-625")}
      closeHref={back}
      action={adjustAction}
      submit={{ label: t("T-253"), look: "primario" }}
    >
      <input type="hidden" name="personId" value={person.id} />
      <input type="hidden" name="back" value={back} />
      <div className="flex flex-col gap-1">
        <span className="eyebrow text-xs">{personLabel}</span>
        <p className="font-semibold">{person.name}</p>
      </div>
      <LabeledField label={semester}>
        <select
          name="termId"
          required
          defaultValue={termId || openTerms[0]?.id}
          className={inputClass}
        >
          {openTerms.map((item) => (
            <option key={item.id} value={item.id}>
              {item.code}
            </option>
          ))}
        </select>
      </LabeledField>
      <LabeledField label={points}>
        <input name="points" type="number" step={1} required className={inputClass} />
      </LabeledField>
      <ReasonField label={reason} help={t("T-628")} />
    </PanelForm>
  );
}

export function ReversePanel({ entry, name, back }: { entry: Entry; name: string; back: string }) {
  return (
    <PanelForm
      title={t("T-630")}
      closeHref={back}
      action={reverseAction}
      submit={{ label: t("T-630"), look: "calido" }}
    >
      <input type="hidden" name="entryId" value={entry.id} />
      <input type="hidden" name="back" value={back} />
      <p>{t("T-631", { puntos: entry.points, nombre: name, motivo: entry.reason })}</p>
      <ReasonField label={tList("T-626")[3]} />
    </PanelForm>
  );
}
