import { canReadCreativeBoard } from "@/app/_authz/creative";
import { findPublicPage, getMemberAnnouncement } from "@/modules/content";
import { listOpenOpportunitiesFor, OPPORTUNITY_KINDS } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  groupRoleHistory,
  listAlumniByYear,
  type MentorshipPerson,
  mentorshipsFor,
} from "@/modules/people";
import { getPrivacyPolicyState } from "@/modules/system";
import { t, tLabels, tList } from "@/shared/copy";
import { bogotaHourToUtc, formatDate } from "@/shared/lib/dates";
import {
  avatar,
  dots,
  lines,
  link,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";

export async function alumniScreen(actor: Actor): Promise<MobileScreen> {
  const years = await listAlumniByYear(),
    [yearTitle] = tList("T-222");
  const sections: MobileSection[] = years.map((g) => ({
    id: String(g.year),
    title: yearTitle.replace("{año}", String(g.year)),
    rows: g.entries.map((e) => ({
      id: e.personId,
      title: e.fullName,
      detail: lines(
        e.committees.join(" · "),
        ...groupRoleHistory(e.roleHistory).flatMap((term) =>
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
      ...avatar(e.photoAssetId),
      meta:
        e.fromTermCode && e.toTermCode
          ? t("T-387", { desde: e.fromTermCode, hasta: e.toTermCode })
          : undefined,
    })),
  }));
  if (!sections.length) sections.push({ id: "empty", rows: [textRow("empty", t("T-386"))] });
  return {
    title: t("T-074"),
    subtitle: lines(t("T-075"), actor.access === "ALUMNI" && t("T-5009")),
    sections,
  };
}
export async function mentorshipScreen(actor: Actor): Promise<MobileScreen> {
  const { mentor, mentees } = await mentorshipsFor(actor.personId);
  const [title, subtitle, mentorTitle, menteesTitle, alumni, empty] = tList("T-5016");
  function person(p: MentorshipPerson) {
    return textRow(p.personId, p.name, dots(p.alumni && alumni, ...p.committees));
  }
  return {
    title,
    subtitle,
    sections: [
      ...(mentor ? [{ id: "mentor", title: mentorTitle, rows: [person(mentor)] }] : []),
      ...(mentees.length
        ? [{ id: "mentees", title: menteesTitle, rows: mentees.map(person) }]
        : []),
      ...(!mentor && !mentees.length ? [{ id: "empty", rows: [textRow("empty", empty)] }] : []),
    ],
  };
}
export async function opportunitiesScreen(actor: Actor): Promise<MobileScreen> {
  const rows = await listOpenOpportunitiesFor(actor.access),
    [title, subtitle, empty] = tList("T-5020"),
    kinds = tLabels("T-5018", OPPORTUNITY_KINDS);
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
              r.closesOn && t("T-5021", { fecha: formatDate(bogotaHourToUtc(r.closesOn, 12)) }),
            ),
          })),
          empty,
        ),
      },
    ],
  };
}
export async function announcementScreen(actor: Actor, id: string): Promise<MobileScreen | null> {
  const item = await getMemberAnnouncement(id);
  if (
    !item ||
    (item.creativeApprovalId &&
      !(item.committeeId && (await canReadCreativeBoard(actor, item.committeeId))))
  )
    return null;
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
  const [policy, page] = await Promise.all([getPrivacyPolicyState(), findPublicPage("privacidad")]);
  const visible = policy.ready && page?.status === "PUBLISHED" && page.body.trim();
  return {
    title: t("T-2085"),
    subtitle: t(visible ? "T-2086" : "T-2088"),
    sections: [
      ...(visible && page
        ? [
            {
              id: "policy",
              title: page.title,
              rows: [
                { id: "body", title: "", markdown: page.body },
                {
                  id: "consent",
                  title: t("T-150", { v: policy.version ?? "—" }),
                  action: {
                    id: "consent",
                    label: t("T-2087"),
                    values: { version: policy.version ?? "" },
                  },
                },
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
