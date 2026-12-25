import { FIELD_TYPES, type FormView } from "@/modules/forms";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { deleteFieldAction, moveFieldAction } from "../actions";

function FieldAction({
  action,
  formId,
  fieldKey,
  direction,
  label,
}: {
  action: (formData: FormData) => Promise<void>;
  formId: string;
  fieldKey: string;
  direction?: "up" | "down";
  label: string;
}) {
  return (
    <ActionForm action={action}>
      <AdminFormBody>
        <input type="hidden" name="formId" value={formId} />
        <input type="hidden" name="key" value={fieldKey} />
        {direction ? <input type="hidden" name="direction" value={direction} /> : null}
        <AdminSubmitButton type="submit" className="boton-secundario min-h-9 px-3 py-1 text-sm">
          {label}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

export function FieldsSection({ view }: { view: FormView }) {
  const base = `/admin/formularios/${view.id}`;
  const [key, label, type, required] = tList("T-923");
  const types = tLabels("T-924", FIELD_TYPES);
  const [up, down, remove] = tList("T-929");
  const [yes, no] = tList("T-1058");
  return (
    <section aria-labelledby="campos" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="campos" className="text-display-md">
          {t("T-918")}
        </h2>
        <Link href={`${base}?campo=nuevo`} className="boton-calido min-h-10 px-4 py-2 text-sm">
          {t("T-922")}
        </Link>
      </div>
      {view.parsedFields.length === 0 ? (
        <p className="text-tinta-suave">{t("T-921")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="admin-data-table w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-borde">
                <th scope="col" className="py-2 pr-4">
                  {label}
                </th>
                <th scope="col" className="py-2 pr-4">
                  {key}
                </th>
                <th scope="col" className="py-2 pr-4">
                  {type}
                </th>
                <th scope="col" className="py-2 pr-4">
                  {required}
                </th>
                <th scope="col" className="py-2 pr-4" />
              </tr>
            </thead>
            <tbody>
              {view.parsedFields.map((field, index) => (
                <tr key={field.key} className="border-b border-borde">
                  <td data-label={label} className="py-2 pr-4 font-semibold">
                    <Link href={`${base}?campo=${field.key}`} className="underline">
                      {field.label}
                    </Link>
                  </td>
                  <td data-label={key} className="py-2 pr-4">
                    <code>{field.key}</code>
                  </td>
                  <td data-label={type} className="py-2 pr-4">
                    {types[field.type] ?? field.type}
                  </td>
                  <td data-label={required} className="py-2 pr-4">
                    {field.required ? yes : no}
                  </td>
                  <td data-label={t("T-1500")} className="py-2 pr-4">
                    <div className="flex flex-wrap gap-2">
                      {index > 0 ? (
                        <FieldAction
                          action={moveFieldAction}
                          direction="up"
                          label={up}
                          formId={view.id}
                          fieldKey={field.key}
                        />
                      ) : null}
                      {index < view.parsedFields.length - 1 ? (
                        <FieldAction
                          action={moveFieldAction}
                          direction="down"
                          label={down}
                          formId={view.id}
                          fieldKey={field.key}
                        />
                      ) : null}
                      <FieldAction
                        action={deleteFieldAction}
                        label={remove}
                        formId={view.id}
                        fieldKey={field.key}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-tinta-suave">{t("T-928")}</p>
    </section>
  );
}
