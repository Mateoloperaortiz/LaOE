import { roleInCommittee } from "@/app/_lib/person-labels";
import { loadCardDetails } from "@/app/_reads/card-details";
import { loadCommittee } from "@/app/_reads/committee";
import { excerpt } from "@/modules/content";
import { listInstitutionalDirectory } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import {
  appointmentLabel,
  boardApprovalLabel,
  getMyMembership,
  listDirectory,
  listInternalCommittees,
  membershipStatusLabel,
  myCandidacies,
  requestCandidacyAs,
} from "@/modules/people";
import { codedOptions, namedOptions } from "@/shared/admin-kit/options";
import { t, tList } from "@/shared/copy";
import { stripAccents } from "@/shared/lib/accents";
import { formatDate } from "@/shared/lib/dates";
import { commandAt } from "./commands";
import {
  actionRow,
  avatar,
  dots,
  emptySection,
  filledSection,
  filteredPath,
  lines,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  pageLinks,
  rowsOr,
  selectField,
  textRow,
} from "./model";

function searchSection(
  id: string,
  title: string,
  values: Record<string, string>,
  fields: MobileField[],
): MobileSection {
  return { id: "search", rows: [actionRow(id, title, { id, label: t("T-250"), values, fields })] };
}
const logo = (key: string | null | undefined) => (key ? `/logos/committees/${key}.svg` : undefined);
const committeesPath = "/app/comites";
const peoplePath = "/app/personas";
const institutionPath = "/app/directorio-institucional";
export const directoryActions: Record<string, MobileCommand> = {
  "directory.people": {
    path: peoplePath,
    run: async (_, v) => filteredPath(peoplePath, { q: v.q ?? "", comite: v.comite ?? "" }),
  },
  "directory.committees": {
    path: committeesPath,
    run: async (_, v) => filteredPath(committeesPath, { q: v.q ?? "" }),
  },
  "directory.institution": {
    path: institutionPath,
    run: async (_, v) => filteredPath(institutionPath, { q: v.q ?? "" }),
  },
  "committee.apply": commandAt(committeesPath, (who, v) =>
    requestCandidacyAs(who, {
      termId: v.termId ?? "",
      committeeId: v.committeeId ?? "",
      roleCode: v.roleCode ?? "",
    }),
  ),
};
export async function institutionScreen(url: URL): Promise<MobileScreen> {
  const [title, subtitle, search, , empty, functions, handles] = tList("T-5141");
  const q = url.searchParams.get("q")?.trim() ?? "";
  const units = await listInstitutionalDirectory({ publishedOnly: true });
  const sections: MobileSection[] = [
    searchSection("directory.institution", search, { q }, [
      { name: "q", label: search, type: "text" },
    ]),
  ];
  for (const unit of units) {
    const rows = unit.people
      .filter((p) =>
        [unit.name, p.fullName, p.role, p.functions, p.handles]
          .join(" ")
          .toLocaleLowerCase("es")
          .includes(q.toLocaleLowerCase("es")),
      )
      .map((p) => ({
        id: p.contactId,
        title: p.fullName,
        detail: lines(
          p.role,
          p.functions && `${functions}: ${p.functions}`,
          p.handles && `${handles}: ${p.handles}`,
        ),
        ...avatar(p.photoAssetId),
      }));
    if (rows.length) sections.push({ id: unit.id, title: unit.name, rows });
  }
  if (sections.length === 1) sections.push(emptySection(empty));
  return { title, subtitle, sections };
}
type Directory = Awaited<ReturnType<typeof listDirectory>>;
type InternalCommittees = Awaited<ReturnType<typeof listInternalCommittees>>;

async function personRows({ rows, term }: Directory): Promise<MobileRow[]> {
  const detailsOf = await loadCardDetails(
    rows.map((p) => p.personId),
    term?.id ?? null,
  );
  return rows.map((p) => {
    const { teams, recognitions, featuredBadges } = detailsOf(p.personId);
    return {
      id: p.personId,
      title: p.fullName,
      meta: membershipStatusLabel(p.status),
      ...avatar(p.photoAssetId),
      detail: [
        ...p.committees.map((c) => roleInCommittee(c, c.name)),
        ...p.appointments.map(appointmentLabel),
        ...teams,
        ...recognitions,
        ...featuredBadges,
      ].join("\n"),
    };
  });
}
export async function peopleScreen(url: URL): Promise<MobileScreen> {
  const q = url.searchParams.get("q")?.trim() ?? "";
  const committeeId = url.searchParams.get("comite") ?? "";
  const raw = Number(url.searchParams.get("pagina") ?? "1");
  const page = Number.isSafeInteger(raw) && raw > 0 && raw < 90000000 ? raw : 1;
  const pageSize = 24;
  const [directory, committees] = await Promise.all([
    listDirectory({ q, committeeId: committeeId || null, page, pageSize }),
    listInternalCommittees(),
  ]);
  const values = { q, comite: committeeId };
  const pages = Math.max(1, Math.ceil(directory.total / pageSize));
  const sections: MobileSection[] = [
    searchSection("directory.people", t("T-071"), values, [
      { name: "q", label: t("T-071"), type: "text" },
      {
        name: "comite",
        label: t("T-372"),
        type: "select",
        options: [{ value: "", label: t("T-373") }, ...namedOptions(committees)],
      },
    ]),
  ];
  const noMatches = q || committeeId ? "T-371" : "T-1679";
  const rows = await personRows(directory);
  sections.push({
    id: "people",
    title: t("T-1678", { n: directory.total }),
    rows: rowsOr(rows, t(directory.term ? noMatches : "T-1688")),
  });
  const pagination = pageLinks(page, pages, (n) =>
    filteredPath(peoplePath, { ...values, pagina: n > 1 ? String(n) : "" }),
  );
  if (pagination.length) sections.push({ id: "pagination", rows: pagination });
  return { title: t("T-070"), sections };
}
function candidacySections(
  { term, roles, history }: Awaited<ReturnType<typeof myCandidacies>>,
  committees: InternalCommittees,
): MobileSection[] {
  const [heading, intro, committeeLabel, roleLabel, submit, past] = tList("T-5154");
  const apply = (termId: string) =>
    actionRow("apply", intro, {
      id: "committee.apply",
      values: { termId },
      label: submit,
      fields: [
        selectField("committeeId", committeeLabel, namedOptions(committees)),
        selectField("roleCode", roleLabel, codedOptions(roles)),
      ],
    });
  return [
    ...(term && roles.length ? [{ id: "apply", title: heading, rows: [apply(term.id)] }] : []),
    ...filledSection(
      "history",
      past,
      history.map((r) =>
        textRow(
          r.id,
          `${r.roleLabel} · ${r.committeeName}`,
          dots(
            formatDate(r.requestedAt),
            r.expired ? tList("T-5205")[0] : boardApprovalLabel(r.status),
            r.decisionNote,
          ),
        ),
      ),
    ),
  ];
}
export async function committeesScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [mine, committees, candidacies] = await Promise.all([
    getMyMembership(actor.personId),
    listInternalCommittees(),
    myCandidacies(actor.personId),
  ]);
  const byId = new Map(committees.map((c) => [c.id, c]));
  const own = new Set(mine.committees.map((c) => c.committeeId));
  const q = url.searchParams.get("q") ?? "";
  const normalize = (s: string) => stripAccents(s).toLocaleLowerCase("es");
  const shown = committees.filter(
    (c) => !own.has(c.id) && normalize(`${c.name} ${c.slug}`).includes(normalize(q)),
  );
  const sections: MobileSection[] = [
    {
      id: "mine",
      title: t("T-375"),
      rows: rowsOr(
        mine.committees.map((c) => ({
          ...link(
            `${committeesPath}/${c.committeeSlug}`,
            c.committeeName,
            roleInCommittee(c, c.committeeName),
          ),
          image: logo(byId.get(c.committeeId)?.logoKey),
        })),
        t("T-376"),
      ),
    },
    searchSection("directory.committees", t("T-2597"), { q }, [
      { name: "q", label: t("T-2597"), type: "text" },
    ]),
    {
      id: "others",
      title: t("T-382"),
      rows: rowsOr(
        shown.map((c) => ({
          ...link(
            `${committeesPath}/${c.slug}`,
            c.name,
            excerpt(c.presentation ?? "", 220) || t("T-310"),
          ),
          image: logo(c.logoKey),
        })),
        t(q ? "T-1550" : "T-2599"),
      ),
    },
    ...candidacySections(candidacies, committees),
  ];
  return { title: t("T-309"), subtitle: t("T-073"), sections };
}
export async function committeeScreen(actor: Actor, slug: string): Promise<MobileScreen | null> {
  const loaded = await loadCommittee(actor, slug);
  if (!loaded) return null;
  const { committee, term, members, announcements, badgesOf, wall } = loaded;
  const sections: MobileSection[] = [
    {
      id: "committee",
      style: "feature",
      rows: [
        {
          id: "presentation",
          title: committee.name,
          image: logo(committee.logoKey),
          markdown: committee.presentation || t("T-310"),
        },
        ...(committee.contactUrl ? [link(committee.contactUrl, t("T-024"))] : []),
        ...(wall
          ? [link(`${committeesPath}/${slug}/muro`, t("T-4967", { comité: committee.name }))]
          : []),
      ],
    },
  ];
  sections.push({
    id: "announcements",
    title: t("T-301"),
    rows: announcements.map((r) =>
      link(
        `/app/cartelera/${r.id}`,
        r.title,
        r.publishedAt ? formatDate(r.publishedAt) : undefined,
      ),
    ),
  });
  sections.push({
    id: "roster",
    title: t("T-383"),
    rows: rowsOr(
      members.map((p) => ({
        id: p.personId,
        title: p.fullName,
        ...avatar(p.photoAssetId),
        meta: membershipStatusLabel(p.status),
        detail: [roleInCommittee(p, committee.name), ...badgesOf(p.personId)].join(" · "),
      })),
      t("T-384"),
    ),
  });
  return { title: committee.name, subtitle: term?.code, sections };
}
