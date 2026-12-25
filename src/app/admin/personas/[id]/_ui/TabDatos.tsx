import { formatBirthDate, type Person360 } from "@/modules/people";
import { getConfig } from "@/modules/system";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { Bloque, Dato } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { addBusinessDays, formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { consentAction } from "../actions";
import { PanelLink } from "./PanelLink";
import { personHref } from "./person";

type Person = Person360["person"];
type ConsentState = Person360["consents"][number];

const CONSENT_TEXTS = {
  MEMBERSHIP: "T-150",
  COMMUNICATIONS: "T-151",
  DIRECTORY_PHOTO: "T-152",
  MEMORIAL: "T-153",
  DATA_PROCESSING: "T-154",
} as const satisfies Record<ConsentState["purpose"], string>;

export function TabDatos({ data, policyReady }: { data: Person360; policyReady: boolean }) {
  const { person } = data;
  return (
    <div className="flex flex-col gap-4">
      <PersonalData person={person} />
      <Bloque titulo={tList("T-502")[1]}>
        {!policyReady ? <PrivacyPolicyNotice admin /> : null}
        <ul className="flex list-none flex-col gap-3 p-0">
          {data.consents.map((consent) => (
            <Consent
              key={consent.purpose}
              person={person}
              consent={consent}
              policyReady={policyReady}
            />
          ))}
        </ul>
      </Bloque>
      <Deletion person={person} />
    </div>
  );
}

function PersonalData({ person }: { person: Person }) {
  const campos = tList("T-427");
  const [estudiante, externo] = tList("T-428");
  return (
    <Bloque titulo={tList("T-502")[0]}>
      {person.anonymizedAt ? null : (
        <PanelLink href={personHref(person.id, "datos", { accion: "editar" })}>
          {t("T-252")}
        </PanelLink>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Dato etiqueta={campos[0]} valor={person.firstName} />
        <Dato etiqueta={campos[1]} valor={person.lastName} />
        <Dato etiqueta={campos[2]} valor={person.email} />
        <Dato etiqueta={campos[3]} valor={person.preferredName} />
        <Dato etiqueta={campos[4]} valor={person.phone} />
        <Dato etiqueta={campos[5]} valor={person.personalEmail} />
        <Dato etiqueta={campos[6]} valor={person.program} />
        <Dato etiqueta={t("T-2010")} valor={person.documentType} />
        <Dato etiqueta={t("T-2011")} valor={person.documentNumber} />
        <Dato etiqueta={t("T-2012")} valor={person.epikId} />
        <Dato
          etiqueta={t("T-2013")}
          valor={person.birthDate ? formatBirthDate(person.birthDate) : null}
        />
        <Dato etiqueta={campos[7]} valor={person.kind === "STUDENT" ? estudiante : externo} />
      </dl>
    </Bloque>
  );
}

/** Un consentimiento con su texto y, si la persona no está anonimizada, el botón de darlo o retirarlo. */
function Consent({
  person,
  consent: { purpose, live },
  policyReady,
}: {
  person: Person;
  consent: ConsentState;
  policyReady: boolean;
}) {
  const [registrar, retirar] = tList("T-503");
  return (
    <li className="flex flex-col gap-2 border-t border-borde pt-3 first:border-t-0 first:pt-0">
      <p className="text-sm">{t(CONSENT_TEXTS[purpose], { v: live?.policyVersion ?? "—" })}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {live ? (
          <Insignia fondo="amarillo">
            {t("T-411", {
              fecha: formatDate(live.acceptedAt),
              v: live.policyVersion,
            })}
          </Insignia>
        ) : (
          <Insignia fondo="paper">{t("T-412")}</Insignia>
        )}
        {person.anonymizedAt ? null : (
          <ActionForm action={consentAction}>
            <AdminFormBody>
              <input type="hidden" name="personId" value={person.id} />
              <input type="hidden" name="purpose" value={purpose} />
              <input type="hidden" name="intent" value={live ? "revoke" : "grant"} />
              <AdminSubmitButton
                type="submit"
                className="boton-secundario min-h-8 px-3 py-1 text-xs"
                disabled={!live && !policyReady}
              >
                {live ? retirar : registrar}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        )}
      </div>
    </li>
  );
}

async function Deletion({ person }: { person: Person }) {
  const deletionDays = await getConfig("privacy.deletionDays");
  return (
    <Bloque titulo={tList("T-502")[2]}>
      {person.deletionRequestedAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {t("T-504", {
              fecha: formatDate(person.deletionRequestedAt),
              vence: formatDate(addBusinessDays(person.deletionRequestedAt, deletionDays ?? 15)),
            })}
          </p>
          {person.anonymizedAt ? (
            <Insignia fondo="paper">{t("T-223")}</Insignia>
          ) : (
            <Link
              href={personHref(person.id, "datos", { accion: "anonimizar" })}
              className="boton-calido min-h-9 px-4 py-1 text-sm"
            >
              {t("T-441")}
            </Link>
          )}
        </div>
      ) : (
        <p className="text-sm text-tinta-suave">—</p>
      )}
    </Bloque>
  );
}
