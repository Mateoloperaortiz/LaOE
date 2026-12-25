import { CalendarLink } from "@/modules/identity/components/CalendarLink";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice } from "@/shared/ui/Notice";
import { rotateCalendarAction } from "../actions";
import { SettingsFormBody } from "../SettingsFormBody";

export function Calendar({ url, rotated }: { url: string; rotated: boolean }) {
  return (
    <>
      <p className="max-w-prose">{t("T-1084")}</p>
      <CalendarLink
        url={url}
        labels={{
          field: t("T-1085"),
          copy: t("T-1086"),
          copied: t("T-1087"),
          open: t("T-1088"),
        }}
      />
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-1091")}</p>
      <ActionForm action={rotateCalendarAction} className="flex flex-col items-start gap-3">
        <SettingsFormBody>
          <button type="submit" className="boton-secundario text-sm">
            {t("T-1089")}
          </button>
          <DoneNotice look="small">{rotated ? t("T-1090") : null}</DoneNotice>
        </SettingsFormBody>
      </ActionForm>
    </>
  );
}
