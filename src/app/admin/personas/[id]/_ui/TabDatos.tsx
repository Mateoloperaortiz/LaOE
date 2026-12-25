import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { consentText, formatBirthDate, type Person360 } from "@/modules/people";
import { getConfig } from "@/modules/system";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { AdminBlock, AdminFact } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { addBusinessDays, formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { consentAction } from "../actions";
import { PanelLink } from "./PanelLink";
import { type Person, personHref } from "./person";

type ConsentState = Person360["consents"][number];

export function PersonalDataTab({ data, policyReady }: { data: Person360; policyReady: boolean }) {
  const { person } = data;
  return (
    <div className="flex flex-col gap-4">
      <PersonalData person={person} />
      <AdminBlock title={tList("T-502")[1]}>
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
      </AdminBlock>
      <Deletion person={person} />
    </div>
  );
}

function PersonalData({ person }: { person: Person }) {
  const labels = tList("T-427");
  const [student, external] = tList("T-428");
  return (
    <AdminBlock title={tList("T-502")[0]}>
      {person.anonymizedAt ? null : (
        <PanelLink href={personHref(person.id, "datos", { accion: "editar" })}>
          {t("T-252")}
        </PanelLink>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AdminFact label={labels[0]} value={person.firstName} />
        <AdminFact label={labels[1]} value={person.lastName} />
        <AdminFact label={labels[2]} value={person.email} />
        <AdminFact label={labels[3]} value={person.preferredName} />
        <AdminFact label={labels[4]} value={person.phone} />
        <AdminFact label={labels[5]} value={person.personalEmail} />
        <AdminFact label={labels[6]} value={person.program} />
        <AdminFact label={t("T-2010")} value={person.documentType} />
        <AdminFact label={t("T-2011")} value={person.documentNumber} />
        <AdminFact label={t("T-2012")} value={person.epikId} />
        <AdminFact
          label={t("T-2013")}
          value={person.birthDate ? formatBirthDate(person.birthDate) : null}
        />
        <AdminFact label={labels[7]} value={person.kind === "STUDENT" ? student : external} />
      </dl>
    </AdminBlock>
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
  const [grant, revoke] = tList("T-503");
  return (
    <li className="flex flex-col gap-2 border-t border-borde pt-3 first:border-t-0 first:pt-0">
      <p className="text-sm">{consentText(purpose, live?.policyVersion)}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {live ? (
          <Insignia background="amarillo">
            {t("T-411", {
              fecha: formatDate(live.acceptedAt),
              v: live.policyVersion,
            })}
          </Insignia>
        ) : (
          <Insignia background="paper">{t("T-412")}</Insignia>
        )}
        {person.anonymizedAt ? null : (
          <RecordForm
            action={consentAction}
            hidden={{ personId: person.id, purpose, intent: live ? "revoke" : "grant" }}
          >
            <AdminSubmitButton
              type="submit"
              className="boton-secundario min-h-8 px-3 py-1 text-xs"
              disabled={!live && !policyReady}
            >
              {live ? revoke : grant}
            </AdminSubmitButton>
          </RecordForm>
        )}
      </div>
    </li>
  );
}

async function Deletion({ person }: { person: Person }) {
  const deletionDays = await getConfig("privacy.deletionDays");
  return (
    <AdminBlock title={tList("T-502")[2]}>
      {person.deletionRequestedAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {t("T-504", {
              fecha: formatDate(person.deletionRequestedAt),
              vence: formatDate(addBusinessDays(person.deletionRequestedAt, deletionDays ?? 15)),
            })}
          </p>
          {person.anonymizedAt ? (
            <Insignia background="paper">{t("T-223")}</Insignia>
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
    </AdminBlock>
  );
}
