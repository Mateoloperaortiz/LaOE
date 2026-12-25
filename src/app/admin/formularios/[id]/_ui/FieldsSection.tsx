import { RecordButton } from "@/app/admin/_kit/RecordForm";
import { FIELD_TYPES, type FormView } from "@/modules/forms";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { deleteFieldAction, moveFieldAction } from "../actions";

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
        <Link href={`${base}?campo=nuevo`} className="boton-calido">
          {t("T-922")}
        </Link>
      </div>
      {view.parsedFields.length === 0 ? (
        <p className="text-tinta-suave">{t("T-921")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="admin-data-table min-w-[40rem] text-left">
            <thead>
              <tr className="border-b border-borde">
                <th scope="col">{label}</th>
                <th scope="col">{key}</th>
                <th scope="col">{type}</th>
                <th scope="col">{required}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {view.parsedFields.map((field, index) => (
                <tr key={field.key} className="border-b border-borde">
                  <td data-label={label} className="font-semibold">
                    <Link href={`${base}?campo=${field.key}`} className="underline">
                      {field.label}
                    </Link>
                  </td>
                  <td data-label={key}>
                    <code>{field.key}</code>
                  </td>
                  <td data-label={type}>{types[field.type] ?? field.type}</td>
                  <td data-label={required}>{field.required ? yes : no}</td>
                  <td data-label={t("T-1500")}>
                    <div className="flex flex-wrap gap-2">
                      {index > 0 ? (
                        <RecordButton
                          action={moveFieldAction}
                          hidden={{ formId: view.id, key: field.key, direction: "up" }}
                        >
                          {up}
                        </RecordButton>
                      ) : null}
                      {index < view.parsedFields.length - 1 ? (
                        <RecordButton
                          action={moveFieldAction}
                          hidden={{ formId: view.id, key: field.key, direction: "down" }}
                        >
                          {down}
                        </RecordButton>
                      ) : null}
                      <RecordButton
                        action={deleteFieldAction}
                        hidden={{ formId: view.id, key: field.key }}
                      >
                        {remove}
                      </RecordButton>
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
