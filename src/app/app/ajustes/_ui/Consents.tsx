import { CONSENT_PURPOSES, type listConsents, SELF_MANAGED_PURPOSES } from "@/modules/people";
import type { getPrivacyPolicyState } from "@/modules/system";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { consentAction } from "../actions";
import { SettingsFormBody } from "../SettingsFormBody";

const CONSENT_TEXTS = {
  MEMBERSHIP: "T-150",
  COMMUNICATIONS: "T-151",
  DIRECTORY_PHOTO: "T-152",
  MEMORIAL: "T-153",
  DATA_PROCESSING: "T-154",
} as const satisfies Record<(typeof CONSENT_PURPOSES)[number], string>;

export function Consents({
  consents,
  policy,
}: {
  consents: Awaited<ReturnType<typeof listConsents>>;
  policy: Awaited<ReturnType<typeof getPrivacyPolicyState>>;
}) {
  const purposeLabels = tLabels("T-516", CONSENT_PURPOSES);
  const [grant, revoke] = tList("T-413");
  const version = policy.version ?? "—";
  return (
    <ul className="flex list-none flex-col gap-4 p-0">
      {consents
        .filter((state) => SELF_MANAGED_PURPOSES.includes(state.purpose))
        .map((state) => (
          <li
            key={state.purpose}
            className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-5"
          >
            <h3 className="text-display-md">{purposeLabels[state.purpose] ?? state.purpose}</h3>
            <p className="max-w-prose text-sm">
              {t(CONSENT_TEXTS[state.purpose], { v: version, versión: version })}
            </p>
            <p className="text-sm font-semibold">
              {state.live
                ? t("T-411", {
                    fecha: formatDate(state.live.acceptedAt),
                    v: state.live.policyVersion,
                  })
                : t("T-412")}
            </p>
            {state.purpose === "MEMBERSHIP" ? (
              <p className="max-w-prose text-sm text-tinta-suave">{t("T-414")}</p>
            ) : (
              <ActionForm action={consentAction}>
                <SettingsFormBody>
                  <input type="hidden" name="purpose" value={state.purpose} />
                  <input type="hidden" name="intent" value={state.live ? "revoke" : "grant"} />
                  <button
                    type="submit"
                    disabled={!state.live && !policy.ready}
                    className={state.live ? "boton-secundario text-sm" : "boton-primario text-sm"}
                  >
                    {state.live ? revoke : grant}
                  </button>
                </SettingsFormBody>
              </ActionForm>
            )}
          </li>
        ))}
    </ul>
  );
}
