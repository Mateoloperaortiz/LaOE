import { OCCASION_CATEGORIES } from "@/modules/participation";
import { sportScoreModeOptions } from "@/modules/participation/admin";
import { tLabels, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { createSeriesAction, proposeOccasionAction } from "../actions";
import { CommitteePanel, Labeled, type PanelFrame } from "./CommitteePanel";

export function NewOccasionPanel({ frame }: { frame: PanelFrame }) {
  const labels = tList("T-563");
  const categoryLabels = tLabels("T-566", OCCASION_CATEGORIES);
  const [automatica, manual] = tList("T-567");
  return (
    <CommitteePanel frame={frame} title={tList("T-652")[0]} action={proposeOccasionAction}>
      <Labeled label={labels[0]}>
        <input name="title" required className={inputClass} />
      </Labeled>
      <Labeled label={labels[3]}>
        <select name="category" defaultValue="OTHER" className={inputClass}>
          {OCCASION_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {categoryLabels[value] ?? value}
            </option>
          ))}
        </select>
      </Labeled>
      <details>
        <summary className="cursor-pointer font-semibold">{categoryLabels.ATHLETIC_MATCH}</summary>
        <MatchFields />
      </details>
      <Labeled label={labels[7]}>
        <input name="startsAt" type="datetime-local" required className={inputClass} />
      </Labeled>
      <Labeled label={labels[8]}>
        <input name="endsAt" type="datetime-local" className={inputClass} />
      </Labeled>
      <Labeled label={labels[6]}>
        <input name="location" className={inputClass} />
      </Labeled>
      <Labeled label={labels[11]}>
        <input name="points" type="number" min={0} defaultValue={0} className={inputClass} />
      </Labeled>
      <Labeled label={labels[12]}>
        <select name="approval" defaultValue="AUTO" className={inputClass}>
          <option value="AUTO">{automatica}</option>
          <option value="MANUAL">{manual}</option>
        </select>
      </Labeled>
      <Labeled label={labels[5]}>
        <textarea name="description" rows={4} className={inputClass} />
      </Labeled>
    </CommitteePanel>
  );
}

/** Lo propio de un partido del Athletic. */
function MatchFields() {
  const [deporte, rival, marcador] = tList("T-5250");
  return (
    <div className="mt-2 grid gap-3">
      <label className="flex flex-col gap-1">
        {deporte}
        <input name="sport" maxLength={80} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        {rival}
        <input name="opponent" maxLength={120} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        {marcador}
        <select name="scoreMode" defaultValue="points" className={inputClass}>
          {sportScoreModeOptions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function SeriesPanel({ frame }: { frame: PanelFrame }) {
  const crearSerie = tList("T-652")[1];
  const [titulo, , hora, duracion, lugar, primera] = tList("T-654");
  return (
    <CommitteePanel
      frame={frame}
      title={crearSerie}
      submit={crearSerie}
      action={createSeriesAction}
    >
      <Labeled label={titulo}>
        <input name="title" required className={inputClass} />
      </Labeled>
      <Labeled label={primera}>
        <input name="firstDate" type="date" required className={inputClass} />
      </Labeled>
      <Labeled label={hora}>
        <input name="time" type="time" required defaultValue="18:00" className={inputClass} />
      </Labeled>
      <Labeled label={duracion}>
        <input
          name="durationMinutes"
          type="number"
          min={15}
          max={600}
          defaultValue={90}
          className={inputClass}
        />
      </Labeled>
      <Labeled label={lugar}>
        <input name="location" className={inputClass} />
      </Labeled>
    </CommitteePanel>
  );
}
