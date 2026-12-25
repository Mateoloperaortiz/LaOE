import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { CardView } from "@/modules/crm";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { namedOptions } from "@/shared/admin-kit/options";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { admitFromCardAction } from "../actions";
import type { AdmissionChoices } from "./card-data";

/** Dar de alta desde la tarjeta: el botón y, con `choices` cargadas, el formulario. */
export function CardAdmission({
  pipelineId,
  card,
  policyReady,
  choices,
}: {
  pipelineId: string;
  card: CardView;
  policyReady: boolean;
  choices: AdmissionChoices | null;
}) {
  if (!policyReady) return <PrivacyPolicyNotice admin />;
  const cardHref = `/admin/pipelines/${pipelineId}?tarjeta=${card.id}`;
  if (!choices) {
    return (
      <Link href={`${cardHref}&alta=1`} className="boton-calido self-start">
        {t("T-983")}
      </Link>
    );
  }
  const { committees, term } = choices;
  return (
    <RecordForm
      action={admitFromCardAction}
      hidden={{ pipelineId, cardId: card.id, termId: term?.id ?? "" }}
      className="flex flex-col gap-4 rounded-xl border border-borde p-4"
    >
      <p className="text-sm">
        {term
          ? t("T-984", { nombre: card.subjectName, término: term.code, min: 1, max: 3 })
          : t("T-989")}
      </p>
      <AdminMultiSelect
        name="committeeIds"
        label={t("T-985")}
        options={namedOptions(committees)}
        required
      />
      <div className="flex gap-3">
        <AdminSubmitButton className="boton-calido" disabled={!term}>
          {t("T-983")}
        </AdminSubmitButton>
        <Link href={cardHref} className="boton-secundario">
          {t("T-254")}
        </Link>
      </div>
    </RecordForm>
  );
}
