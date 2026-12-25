import { SelectField, TextAreaField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { RecordPanel } from "@/app/admin/_kit/RecordPanel";
import { FIELD_TYPES, type FormField } from "@/modules/forms";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { optionsOf } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { saveFieldAction } from "../actions";

/** Panel para agregar un campo o, si recibe uno, editarlo. */
export function FieldPanel({
  formId,
  field,
  error,
}: {
  formId: string;
  field: FormField | undefined;
  error: string;
}) {
  const closeHref = `/admin/formularios/${formId}`;
  const [key, label, type, required, help, options] = tList("T-923");
  const types = tLabels("T-924", FIELD_TYPES);
  return (
    <RecordPanel
      title={field ? `${t("T-252")} · ${field.label}` : t("T-922")}
      closeHref={closeHref}
      error={error}
    >
      <RecordForm
        action={saveFieldAction}
        hidden={{ formId, originalKey: field?.key ?? "" }}
        className="flex flex-col gap-4"
      >
        <TextField
          id="campo-key"
          label={key}
          help={t("T-925")}
          name="key"
          required
          defaultValue={field?.key ?? ""}
          pattern="[a-z0-9_]{1,40}"
        />
        <TextField
          id="campo-label"
          label={label}
          name="label"
          required
          maxLength={120}
          defaultValue={field?.label ?? ""}
        />
        <SelectField
          id="campo-type"
          label={type}
          name="type"
          defaultValue={field?.type ?? "TEXT"}
          options={optionsOf(FIELD_TYPES, types)}
        />
        <AdminCheckbox
          id="campo-required"
          name="required"
          label={required}
          defaultChecked={field?.required ?? false}
        />
        <TextField
          id="campo-help"
          label={help}
          name="help"
          maxLength={200}
          defaultValue={field?.help ?? ""}
        />
        <TextAreaField
          id="campo-options"
          label={options}
          help={t("T-927")}
          name="options"
          rows={5}
          defaultValue={(field?.options ?? []).join("\n")}
        />
        <div className="flex gap-3">
          <AdminSubmitButton type="submit" className="boton-calido">
            {t("T-253")}
          </AdminSubmitButton>
          <Link href={closeHref} className="boton-secundario">
            {t("T-254")}
          </Link>
        </div>
      </RecordForm>
    </RecordPanel>
  );
}
