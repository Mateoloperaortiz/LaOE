import { FIELD_TYPES, type FormField } from "@/modules/forms";
import { ResourcePanel } from "@/shared/admin-kit";
import { Campo, Casilla, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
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
    <ResourcePanel
      title={field ? `${t("T-252")} · ${field.label}` : t("T-922")}
      closeHref={closeHref}
      closeLabel={t("T-291")}
    >
      <ErrorNotice look="box">{error}</ErrorNotice>
      <ActionForm action={saveFieldAction} className="flex flex-col gap-4">
        <AdminFormBody>
          <input type="hidden" name="formId" value={formId} />
          <input type="hidden" name="originalKey" value={field?.key ?? ""} />
          <Campo id="campo-key" label={key} help={t("T-925")}>
            <input
              id="campo-key"
              name="key"
              required
              defaultValue={field?.key ?? ""}
              pattern="[a-z0-9_]{1,40}"
              className={inputClass}
            />
          </Campo>
          <Campo id="campo-label" label={label}>
            <input
              id="campo-label"
              name="label"
              required
              maxLength={120}
              defaultValue={field?.label ?? ""}
              className={inputClass}
            />
          </Campo>
          <Campo id="campo-type" label={type}>
            <select
              id="campo-type"
              name="type"
              defaultValue={field?.type ?? "TEXT"}
              className={inputClass}
            >
              {FIELD_TYPES.map((value) => (
                <option key={value} value={value}>
                  {types[value] ?? value}
                </option>
              ))}
            </select>
          </Campo>
          <Casilla
            id="campo-required"
            name="required"
            label={required}
            defaultChecked={field?.required ?? false}
          />
          <Campo id="campo-help" label={help}>
            <input
              id="campo-help"
              name="help"
              maxLength={200}
              defaultValue={field?.help ?? ""}
              className={inputClass}
            />
          </Campo>
          <Campo id="campo-options" label={options} help={t("T-927")}>
            <textarea
              id="campo-options"
              name="options"
              rows={5}
              defaultValue={(field?.options ?? []).join("\n")}
              className={inputClass}
            />
          </Campo>
          <div className="flex gap-3">
            <AdminSubmitButton type="submit" className="boton-calido">
              {t("T-253")}
            </AdminSubmitButton>
            <Link href={closeHref} className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </ResourcePanel>
  );
}
