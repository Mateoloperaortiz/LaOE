import { readAnnouncement } from "@/app/_authz/creative";
import { actorContext } from "@/app/_lib/actor";
import { loadPublishedPolicy } from "@/app/_reads/privacy-policy";
import { listOpenOpportunitiesFor, OPPORTUNITY_KINDS } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  consentText,
  groupRoleHistory,
  listAlumniByYear,
  type MentorshipPerson,
  mentorshipsFor,
  recordConsentAs,
} from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDay } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  actionRow,
  avatar,
  dots,
  emptySection,
  filledSection,
  lines,
  link,
  type MobileCommand,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

export async function alumniScreen(actor: Actor): Promise<MobileScreen> {
  const years = await listAlumniByYear();
  const [yearTitle] = tList("T-222");
  const sections: MobileSection[] = years.map((yearGroup) => ({
    id: String(yearGroup.year),
    title: yearTitle.replace("{año}", String(yearGroup.year)),
    rows: yearGroup.entries.map((alumnus) => ({
      id: alumnus.personId,
      title: alumnus.fullName,
      detail: lines(
        alumnus.committees.join(" · "),
        ...groupRoleHistory(alumnus.roleHistory).flatMap((term) =>
          term.scopes.flatMap((group) =>
            group.items.map((role) =>
              dots(
                term.termCode,
                group.scope,
                role.label,
                role.endedAt && formatDate(role.endedAt),
              ),
            ),
          ),
        ),
      ),
      ...avatar(alumnus.photoAssetId),
      meta:
        alumnus.fromTermCode && alumnus.toTermCode
          ? t("T-387", { desde: alumnus.fromTermCode, hasta: alumnus.toTermCode })
          : undefined,
    })),
  }));
  if (!sections.length) sections.push(emptySection(t("T-386")));
  return {
    title: t("T-074"),
    subtitle: lines(t("T-075"), actor.access === "ALUMNI" && t("T-5009")),
    sections,
  };
}
export async function mentorshipScreen(actor: Actor): Promise<MobileScreen> {
  const { mentor, mentees } = await mentorshipsFor(actor.personId);
  const [title, subtitle, mentorTitle, menteesTitle, alumni, empty] = tList("T-5016");
  function personRow(p: MentorshipPerson) {
    return textRow(p.personId, p.name, dots(p.alumni && alumni, ...p.committees));
  }
  return {
    title,
    subtitle,
    sections: [
      ...(mentor ? [{ id: "mentor", title: mentorTitle, rows: [personRow(mentor)] }] : []),
      ...filledSection("mentees", menteesTitle, mentees.map(personRow)),
      ...(!mentor && !mentees.length ? [emptySection(empty)] : []),
    ],
  };
}
export async function opportunitiesScreen(actor: Actor): Promise<MobileScreen> {
  const rows = await listOpenOpportunitiesFor(actor.access);
  const [title, subtitle, empty] = tList("T-5020");
  const kinds = tLabels("T-5018", OPPORTUNITY_KINDS);
  return {
    title,
    subtitle,
    sections: [
      {
        id: "opportunities",
        rows: rowsOr(
          rows.map((r) => ({
            id: r.id,
            title: r.title,
            markdown: r.description || undefined,
            href: r.url || undefined,
            meta: dots(
              kinds[r.kind],
              r.organizationName,
              r.closesOn && t("T-5021", { fecha: formatDay(r.closesOn) }),
            ),
          })),
          empty,
        ),
      },
    ],
  };
}
export async function announcementScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const item = await readAnnouncement(actor, id);
  if (!item) return null;
  return {
    title: item.title,
    subtitle: t("T-313", { fecha: formatDate(item.publishedAt) }),
    sections: [
      {
        id: "body",
        rows: item.creativeApprovalId
          ? [
              textRow("announcement", item.body),
              link(`/api/piezas/${item.creativeApprovalId}`, tList("T-5182")[3]),
            ]
          : [{ id: "announcement", title: "", markdown: item.body }],
      },
    ],
  };
}
export async function consentScreen(): Promise<MobileScreen> {
  const { version, page } = await loadPublishedPolicy();
  return {
    title: t("T-2085"),
    subtitle: t(page ? "T-2086" : "T-2088"),
    sections: [
      ...(page
        ? [
            {
              id: "policy",
              title: page.title,
              rows: [
                { id: "body", title: "", markdown: page.body },
                actionRow("consent", consentText("MEMBERSHIP", version), {
                  id: "consent",
                  label: t("T-2087"),
                  values: { version: version ?? "" },
                }),
              ],
            },
          ]
        : []),
      {
        id: "rights",
        rows: [link("/privacidad", t("T-865")), link("/app/ajustes/privacidad", tList("T-133")[5])],
      },
    ],
  };
}

export const communityCommands: Record<string, MobileCommand> = {
  consent: {
    path: "/autorizacion",
    async run(actor, values) {
      const { version, page } = await loadPublishedPolicy();
      if (!page || !version || values.version !== version) throw new DomainError(t("T-2088"));
      await recordConsentAs(await actorContext(actor), actor.personId, "MEMBERSHIP", "SELF");
      return actor.access === "ALUMNI" ? "/app/egresados" : "/app";
    },
  },
};
