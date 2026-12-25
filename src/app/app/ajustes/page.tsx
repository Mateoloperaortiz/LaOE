import type { Metadata } from "next";
import type { ComponentProps, ReactNode } from "react";
import { isDownloadPending } from "@/app/_lib/download";
import { getEnv } from "@/env";
import { getPreferences, listSubscriptionsFor } from "@/modules/comms";
import {
  getOrCreateCalendarToken,
  hasPassword,
  listSessionsFor,
  requireActor,
} from "@/modules/identity";
import { canParticipate, getPersonRecord, getSocialVisible, listConsents } from "@/modules/people";
import { getPrivacyPolicyState, requireConfig } from "@/modules/system";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { BarraTitulo } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { DoneNotice } from "@/shared/ui/Notice";
import { AccountDeletion } from "./_ui/AccountDeletion";
import { Calendar } from "./_ui/Calendar";
import { Consents } from "./_ui/Consents";
import { Notifications } from "./_ui/Notifications";
import { PersonalData } from "./_ui/PersonalData";
import { Sessions } from "./_ui/Sessions";
import { SettingsSections } from "./SettingsSections";
import "./settings.css";

const SECTION_IDS = [
  "mis-datos",
  "notificaciones",
  "calendario",
  "sesiones",
  "consentimientos",
  "privacidad",
] as const;
export const metadata: Metadata = { title: t("T-418") };

export default async function SettingsPage({ searchParams }: PageProps<"/app/ajustes">) {
  const actor = await requireActor("/app/ajustes");
  const params = await searchParams;
  const saved = typeof params.guardado === "string" ? params.guardado : "";
  const policyPending = params.error === "policy-pending";
  const confirming = params.confirmar === "1";
  const downloadPending = isDownloadPending(params);
  const [
    who,
    consents,
    sessions,
    deletionDays,
    policy,
    devices,
    preferences,
    withPassword,
    social,
  ] = await Promise.all([
    getPersonRecord(actor.personId),
    listConsents(actor.personId),
    listSessionsFor(actor.personId),
    requireConfig("privacy.deletionDays"),
    getPrivacyPolicyState(),
    listSubscriptionsFor(actor.personId),
    getPreferences(actor.personId),
    hasPassword(actor.personId),
    getSocialVisible(actor.personId),
  ]);

  const calendarUrl = canParticipate(actor.membershipStatus)
    ? `${getEnv().APP_URL.replace(/\/$/, "")}/api/ics/mi-agenda.ics?t=${await getOrCreateCalendarToken(actor.personId)}`
    : null;
  const sectionLabels = tLabels("T-133", SECTION_IDS);
  const sections = SECTION_IDS.filter((id) => id !== "calendario" || calendarUrl !== null).map(
    (id) => ({ id, label: sectionLabels[id] ?? id }),
  );
  const initialSection = () => {
    if (confirming || downloadPending) return "privacidad";
    if (policyPending) return "consentimientos";
    if (saved === "dispositivo") return "notificaciones";
    return sections.some((section) => section.id === saved) ? saved : "mis-datos";
  };
  return (
    <div className="member-settings flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <h1 className="text-display-lg">{t("T-418")}</h1>
        <p className="max-w-prose text-tinta-suave">{t("T-1633")}</p>
      </header>
      {/* Cada hijo directo lleva su id: con él `SettingsSections` muestra la sección activa. */}
      <SettingsSections label={t("T-418")} sections={sections} initialSection={initialSection()}>
        <Section id="mis-datos" color="azul" title={sectionLabels["mis-datos"]}>
          <PersonalData actor={actor} who={who} />
        </Section>
        <Section id="notificaciones" color="amarillo" title={sectionLabels.notificaciones}>
          <Notifications
            devices={devices}
            preferences={preferences}
            socialVisible={social}
            saved={saved}
          />
        </Section>
        {calendarUrl ? (
          <Section id="calendario" color="sky" title={sectionLabels.calendario}>
            <Calendar url={calendarUrl} rotated={saved === "calendario"} />
          </Section>
        ) : null}
        <Section id="sesiones" color="naranja" title={sectionLabels.sesiones}>
          <Sessions
            title={sectionLabels.sesiones}
            sessions={sessions}
            currentId={actor.sessionId}
            hasPassword={withPassword}
          />
        </Section>
        <Section id="consentimientos" color="azul" title={sectionLabels.consentimientos}>
          {!policy.ready || policyPending ? <PrivacyPolicyNotice /> : null}
          <Consents consents={consents} policy={policy} />
          <DoneNotice look="small">{saved === "consentimientos" ? t("T-259") : null}</DoneNotice>
        </Section>
        <Section id="privacidad" color="sky" title={sectionLabels.privacidad}>
          <a href="/api/mis-datos" className="boton-secundario self-start">
            {t("T-135")}
          </a>
          <DoneNotice look="small">{downloadPending ? t("T-3211") : null}</DoneNotice>
          <AccountDeletion
            requestedAt={who?.deletionRequestedAt}
            days={deletionDays}
            confirming={confirming}
          />
          <DoneNotice look="small">{saved === "privacidad" ? t("T-259") : null}</DoneNotice>
        </Section>
      </SettingsSections>
    </div>
  );
}

function Section({
  id,
  color,
  title,
  children,
}: {
  id: (typeof SECTION_IDS)[number];
  color: NonNullable<ComponentProps<typeof BarraTitulo>["color"]>;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="flex flex-col gap-6">
      <BarraTitulo color={color} className="self-start">
        <span id={`${id}-titulo`}>{title}</span>
      </BarraTitulo>
      {children}
    </section>
  );
}
