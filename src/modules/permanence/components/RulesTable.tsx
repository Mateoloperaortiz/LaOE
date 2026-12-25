import { APPLIES_TO, COMPUTATIONS, type Rule } from "@/modules/permanence";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";

// Una tabla de permanencia (general o de un comité) con sus sumas frente al nominal, su estado y sus
// criterios; los enlaces de edición los arma la página según el rol.

type Props = {
  title: string;
  nominal: number;
  sums: { veterans: number; newcomers: number };
  deviates: boolean;
  rules: Rule[];
  lockedAt: Date | null;
  comment: string | null;
  /** Enlace para editar cada criterio; null cuando no se puede editar. */
  editHref: ((id: string) => string) | null;
  deleteAction: ((formData: FormData) => void | Promise<void>) | null;
  /** Campos ocultos que la acción de borrar necesita (término, comité o slug). */
  deleteHidden: Record<string, string>;
  actions: React.ReactNode;
};

function DeleteRuleForm({
  action,
  hidden,
}: {
  action: (formData: FormData) => void | Promise<void>;
  hidden: Record<string, string>;
}) {
  return (
    <ActionForm action={action} className="ml-3 inline">
      <AdminFormBody>
        <HiddenFields values={hidden} />
        <AdminSubmitButton type="submit" className="underline">
          {t("T-843")}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

export function RulesTable({
  title,
  nominal,
  sums,
  deviates,
  rules,
  lockedAt,
  comment,
  editHref,
  deleteAction,
  deleteHidden,
  actions,
}: Props) {
  const [emptyLabel, openLabel, lockedLabel] = tList("T-738");
  const appliesLabels = tLabels("T-717", APPLIES_TO);
  const computationLabels = tLabels("T-718", COMPUTATIONS);
  const [
    keyHeader,
    nameHeader,
    ,
    weightHeader,
    appliesToHeader,
    computationHeader,
    sortOrderHeader,
  ] = tList("T-716");
  const isEmpty = rules.length === 0;
  const openStateText = isEmpty ? emptyLabel : openLabel;
  const openStateColor = isEmpty ? "paper" : "sky";
  const stateLabel = lockedAt
    ? lockedLabel.replace("{fecha}", formatDateTime(lockedAt))
    : openStateText;
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-4 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-display-md">{title}</h2>
          <p className="text-sm text-tinta-suave">
            {t("T-713", { v: sums.veterans, n: sums.newcomers, nominal })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Insignia background={lockedAt ? "naranja" : openStateColor}>{stateLabel}</Insignia>
            {deviates && !isEmpty ? (
              <span className="text-sm font-semibold text-oe-navy">{t("T-714", { nominal })}</span>
            ) : null}
          </div>
          {comment ? (
            <p className="rounded-xl bg-oe-yellow-soft px-3 py-2 text-oe-navy text-sm">{comment}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      {isEmpty ? null : (
        <AdminTableRegion label={title} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                {[
                  sortOrderHeader,
                  nameHeader,
                  keyHeader,
                  weightHeader,
                  appliesToHeader,
                  computationHeader,
                ].map((column) => (
                  <th key={column} scope="col" className="eyebrow py-2 pr-3 text-xs">
                    {column}
                  </th>
                ))}
                {editHref ? <th scope="col" className="py-2" /> : null}
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-borde border-t">
                  <td className="py-2 pr-3 tabular-nums">{rule.sortOrder}</td>
                  <td className="py-2 pr-3 font-semibold">{rule.label}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{rule.key}</td>
                  <td className="py-2 pr-3 tabular-nums">{rule.weight}</td>
                  <td className="py-2 pr-3">{appliesLabels[rule.appliesTo] ?? ""}</td>
                  <td className="py-2 pr-3">
                    {computationLabels[rule.computation] ?? rule.computation}
                  </td>
                  {editHref ? (
                    <td className="py-2 text-right whitespace-nowrap">
                      <Link href={editHref(rule.id)} className="underline">
                        {t("T-252")}
                      </Link>
                      {deleteAction ? (
                        <DeleteRuleForm
                          action={deleteAction}
                          hidden={{ id: rule.id, ...deleteHidden }}
                        />
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
    </section>
  );
}
