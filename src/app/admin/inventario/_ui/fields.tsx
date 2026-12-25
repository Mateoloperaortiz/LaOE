import { t } from "@/shared/copy";
import { Field, TextInput } from "@/shared/ui/Field";

/** El motivo que piden los ajustes, las cancelaciones y las pérdidas. */
export function ReasonField({ id }: { id: string }) {
  return (
    <Field id={id} label={t("T-4326")}>
      <TextInput id={id} name="reason" minLength={5} maxLength={1000} required />
    </Field>
  );
}

export function UnitCheckboxes({ units }: { units: Array<{ id: string; barcode: string }> }) {
  return units.map((unit) => (
    <label key={unit.id} className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="unitId" value={unit.id} />
      <code>{unit.barcode}</code>
    </label>
  ));
}
