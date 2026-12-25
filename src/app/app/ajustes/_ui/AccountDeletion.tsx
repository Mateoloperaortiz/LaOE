import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { requestDeletionAction } from "../actions";
import { SettingsFormBody } from "../SettingsFormBody";

export function AccountDeletion({
  requestedAt,
  days,
  confirming,
}: {
  requestedAt: Date | null | undefined;
  days: number;
  confirming: boolean;
}) {
  if (requestedAt) {
    return (
      <p className="max-w-prose font-semibold">
        {t("T-416", { fecha: formatDate(requestedAt), n: days })}
      </p>
    );
  }
  if (confirming) {
    return (
      <ActionForm action={requestDeletionAction} className="flex flex-col gap-4">
        <SettingsFormBody>
          <p className="max-w-prose">{t("T-415")}</p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton-primario">
              {t("T-417")}
            </button>
            <Link href="/app/ajustes#privacidad" className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </SettingsFormBody>
      </ActionForm>
    );
  }
  return (
    <Link href="/app/ajustes?confirmar=1#privacidad" className="boton-secundario self-start">
      {t("T-136")}
    </Link>
  );
}
