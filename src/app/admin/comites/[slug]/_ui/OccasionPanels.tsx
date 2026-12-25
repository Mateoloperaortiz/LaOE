import { OCCASION_CATEGORIES } from "@/modules/participation";
import { sportScoreModeOptions } from "@/modules/participation/admin";
import { tLabels, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledField } from "@/shared/ui/LabeledField";
import { createSeriesAction, proposeOccasionAction } from "../actions";
import { CommitteePanel, type PanelFrame } from "./CommitteePanel";

export function NewOccasionPanel({ frame }: { frame: PanelFrame }) {
  const labels = tList("T-563");
  const categoryLabels = tLabels("T-566", OCCASION_CATEGORIES);
  const [automatic, manual] = tList("T-567");
  return (
    <CommitteePanel frame={frame} title={tList("T-652")[0]} action={proposeOccasionAction}>
      <LabeledField label={labels[0]}>
        <input name="title" required className={inputClass} />
      </LabeledField>
      <LabeledField label={labels[3]}>
        <select name="category" defaultValue="OTHER" className={inputClass}>
          {OCCASION_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {categoryLabels[value] ?? value}
            </option>
          ))}
        </select>
      </LabeledField>
      <details>
        <summary className="cursor-pointer font-semibold">{categoryLabels.ATHLETIC_MATCH}</summary>
        <MatchFields />
      </details>
      <LabeledField label={labels[7]}>
        <input name="startsAt" type="datetime-local" required className={inputClass} />
      </LabeledField>
      <LabeledField label={labels[8]}>
        <input name="endsAt" type="datetime-local" className={inputClass} />
      </LabeledField>
      <LabeledField label={labels[6]}>
        <input name="location" className={inputClass} />
      </LabeledField>
      <LabeledField label={labels[11]}>
        <input name="points" type="number" min={0} defaultValue={0} className={inputClass} />
      </LabeledField>
      <LabeledField label={labels[12]}>
        <select name="approval" defaultValue="AUTO" className={inputClass}>
          <option value="AUTO">{automatic}</option>
          <option value="MANUAL">{manual}</option>
        </select>
      </LabeledField>
      <LabeledField label={labels[5]}>
        <textarea name="description" rows={4} className={inputClass} />
      </LabeledField>
    </CommitteePanel>
  );
}

/** Lo propio de un partido del Athletic. */
function MatchFields() {
  const [sport, rival, scoreMode] = tList("T-5250");
  return (
    <div className="mt-2 grid gap-3">
      <label className="flex flex-col gap-1">
        {sport}
        <input name="sport" maxLength={80} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        {rival}
        <input name="opponent" maxLength={120} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        {scoreMode}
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
  const createSeries = tList("T-652")[1];
  const [title, , time, duration, location, firstDate] = tList("T-654");
  return (
    <CommitteePanel
      frame={frame}
      title={createSeries}
      submit={createSeries}
      action={createSeriesAction}
    >
      <LabeledField label={title}>
        <input name="title" required className={inputClass} />
      </LabeledField>
      <LabeledField label={firstDate}>
        <input name="firstDate" type="date" required className={inputClass} />
      </LabeledField>
      <LabeledField label={time}>
        <input name="time" type="time" required defaultValue="18:00" className={inputClass} />
      </LabeledField>
      <LabeledField label={duration}>
        <input
          name="durationMinutes"
          type="number"
          min={15}
          max={600}
          defaultValue={90}
          className={inputClass}
        />
      </LabeledField>
      <LabeledField label={location}>
        <input name="location" className={inputClass} />
      </LabeledField>
    </CommitteePanel>
  );
}
