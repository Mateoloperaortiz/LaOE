import { canReadCreativeBoard } from "@/app/_authz/creative";
import { actorContext } from "@/app/_lib/actor";
import { cargoEnComite, cargoEtiqueta, estadoEtiqueta } from "@/app/app/_ui/PersonaTarjeta";
import { excerpt, listCommitteeAnnouncements } from "@/modules/content";
import { listInstitutionalDirectory, listRecognitionsByPeople, monthName } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { listFeaturedBadgesFor, loadGamificationSettings } from "@/modules/participation";
import {
  boardApprovalLabel,
  getMyMembership,
  listDirectory,
  listInternalCommittees,
  listInternalRoster,
  myCandidacies,
  requestCandidacyAs,
} from "@/modules/people";
import { listTeamParticipations } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { stripAccents } from "@/shared/lib/accents";
import { formatDate } from "@/shared/lib/dates";
import { mediaUrl } from "@/shared/lib/media";
import {
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

function searchLink(path: string, values: Record<string, string>, page?: number) {
  const params = new URLSearchParams(Object.entries(values).filter(([, v]) => v !== ""));
  if (page && page > 1) params.set("pagina", String(page));
  const query = params.toString();
  return path + (query ? `?${query}` : "");
}
function filters(
  id: string,
  title: string,
  values: Record<string, string>,
  fields: MobileField[],
): MobileSection {
  return { id: "search", rows: [{ id, title, action: { id, label: t("T-250"), values, fields } }] };
}
const committees = "/app/comites",
  people = "/app/personas",
  institution = "/app/directorio-institucional";
export const directoryActions: Record<string, MobileCommand> = {
  "directory.people": {
    path: people,
    run: async (_, v) => searchLink(people, { q: v.q ?? "", comite: v.comite ?? "" }),
  },
  "directory.committees": {
    path: committees,
    run: async (_, v) => searchLink(committees, { q: v.q ?? "" }),
  },
  "directory.institution": {
    path: institution,
    run: async (_, v) => searchLink(institution, { q: v.q ?? "" }),
  },
  "committee.apply": {
    path: committees,
    async run(actor, v) {
      await requestCandidacyAs(await actorContext(actor), {
        termId: v.termId ?? "",
        committeeId: v.committeeId ?? "",
        roleCode: v.roleCode ?? "",
      });
      return committees;
    },
  },
};
export async function institutionScreen(url: URL): Promise<MobileScreen> {
  const [title, subtitle, search, , empty, functions, handles] = tList("T-5141");
  const q = url.searchParams.get("q")?.trim() ?? "";
  const units = await listInstitutionalDirectory({ publishedOnly: true });
  const sections: MobileSection[] = [
    filters("directory.institution", search, { q }, [{ name: "q", label: search, type: "text" }]),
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
        detail: [
          p.role,
          p.functions && `${functions}: ${p.functions}`,
          p.handles && `${handles}: ${p.handles}`,
        ]
          .filter(Boolean)
          .join("\n"),
        avatar: true,
        image: p.photoAssetId ? mediaUrl(p.photoAssetId, 480) : undefined,
      }));
    if (rows.length) sections.push({ id: unit.id, title: unit.name, rows });
  }
  if (sections.length === 1) sections.push({ id: "empty", rows: [textRow("empty", empty)] });
  return { title, subtitle, sections };
}
export async function peopleScreen(url: URL): Promise<MobileScreen> {
  const q = url.searchParams.get("q")?.trim() ?? "",
    comite = url.searchParams.get("comite") ?? "";
  const raw = Number(url.searchParams.get("pagina") ?? "1"),
    page = Number.isSafeInteger(raw) && raw > 0 && raw < 90000000 ? raw : 1;
  const [directory, coms, games] = await Promise.all([
    listDirectory({ q, committeeId: comite || null, page, pageSize: 24 }),
    listInternalCommittees(),
    loadGamificationSettings(),
  ]);
  const ids = directory.rows.map((r) => r.personId),
    term = directory.term;
  const [teams, recognitions, badges] = await Promise.all([
    term ? listTeamParticipations(ids, term.id) : null,
    term ? listRecognitionsByPeople(ids, term.id) : null,
    games.enabled ? listFeaturedBadgesFor(ids) : null,
  ]);
  const values = { q, comite },
    pages = Math.max(1, Math.ceil(directory.total / 24));
  const sections: MobileSection[] = [
    filters("directory.people", t("T-071"), values, [
      { name: "q", label: t("T-071"), type: "text" },
      {
        name: "comite",
        label: t("T-372"),
        type: "select",
        options: [
          { value: "", label: t("T-373") },
          ...coms.map((c) => ({ value: c.id, label: c.name })),
        ],
      },
    ]),
  ];
  const rows: MobileRow[] = directory.rows.map((p) => ({
    id: p.personId,
    title: p.fullName,
    meta: estadoEtiqueta(p.status),
    avatar: true,
    image: p.photoAssetId ? mediaUrl(p.photoAssetId, 480) : undefined,
    detail: [
      ...p.committees.map((c) => cargoEnComite(c, c.name)),
      ...p.appointments.map(cargoEtiqueta),
      ...(teams?.get(p.personId) ?? []).map((r) => r.label),
      ...(recognitions?.get(p.personId) ?? [])
        .filter((r) => r.announcementId && r.kind === "MEMBER_OF_MONTH")
        .map((r) => t("T-703", { mes: monthName(r.month) })),
      ...(badges?.get(p.personId) ?? []).map(
        (b) => `${b.name} · ${t("T-2482", { nivel: b.level })}`,
      ),
    ].join("\n"),
  }));
  sections.push({
    id: "people",
    title: t("T-1678", { n: directory.total }),
    rows: rows.length
      ? rows
      : [textRow("empty", t(!term ? "T-1688" : q || comite ? "T-371" : "T-1679"))],
  });
  if (page > 1 || page < pages) {
    const [prev, next] = tList("T-258");
    sections.push({
      id: "pagination",
      rows: [
        ...(page > 1 ? [link(searchLink(people, values, Math.min(pages, page - 1)), prev)] : []),
        ...(page < pages ? [link(searchLink(people, values, page + 1), next)] : []),
      ],
    });
  }
  return { title: t("T-070"), sections };
}
export async function committeesScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [mine, all, candidacies] = await Promise.all([
    getMyMembership(actor.personId),
    listInternalCommittees(),
    myCandidacies(actor.personId),
  ]);
  const byId = new Map(all.map((c) => [c.id, c])),
    own = new Set(mine.committees.map((c) => c.committeeId));
  const q = url.searchParams.get("q") ?? "",
    norm = (s: string) => stripAccents(s).toLocaleLowerCase("es");
  const committeeLink = (
    slug: string,
    name: string,
    desc: string,
    logo: string | null | undefined,
  ) => ({
    ...link(`${committees}/${slug}`, name, desc),
    image: logo ? `/logos/committees/${logo}.svg` : undefined,
  });
  const shown = all.filter((c) => !own.has(c.id) && norm(`${c.name} ${c.slug}`).includes(norm(q)));
  const sections: MobileSection[] = [
    {
      id: "mine",
      title: t("T-375"),
      rows: mine.committees.length
        ? mine.committees.map((c) =>
            committeeLink(
              c.committeeSlug,
              c.committeeName,
              cargoEnComite(c, c.committeeName),
              byId.get(c.committeeId)?.logoKey,
            ),
          )
        : [textRow("empty", t("T-376"))],
    },
    filters("directory.committees", t("T-2597"), { q }, [
      { name: "q", label: t("T-2597"), type: "text" },
    ]),
    {
      id: "others",
      title: t("T-382"),
      rows: shown.length
        ? shown.map((c) =>
            committeeLink(
              c.slug,
              c.name,
              excerpt(c.presentation ?? "", 220) || t("T-310"),
              c.logoKey,
            ),
          )
        : [textRow("empty", t(q ? "T-1550" : "T-2599"))],
    },
  ];
  const [heading, intro, committeeLabel, roleLabel, submit, history] = tList("T-5154");
  if (candidacies.term && candidacies.roles.length)
    sections.push({
      id: "apply",
      title: heading,
      rows: [
        {
          id: "apply",
          title: intro,
          action: {
            id: "committee.apply",
            values: { termId: candidacies.term.id },
            label: submit,
            fields: [
              {
                name: "committeeId",
                label: committeeLabel,
                type: "select",
                required: true,
                options: all.map((c) => ({ value: c.id, label: c.name })),
              },
              {
                name: "roleCode",
                label: roleLabel,
                type: "select",
                required: true,
                options: candidacies.roles.map((r) => ({ value: r.code, label: r.label })),
              },
            ],
          },
        },
      ],
    });
  if (candidacies.history.length)
    sections.push({
      id: "history",
      title: history,
      rows: candidacies.history.map((r) =>
        textRow(
          r.id,
          `${r.roleLabel} · ${r.committeeName}`,
          [
            formatDate(r.requestedAt),
            r.expired ? tList("T-5205")[0] : boardApprovalLabel(r.status),
            r.decisionNote,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      ),
    });
  return { title: t("T-309"), subtitle: t("T-073"), sections };
}
export async function committeeScreen(actor: Actor, slug: string): Promise<MobileScreen | null> {
  const roster = await listInternalRoster(slug);
  if (!roster) return null;
  const { committee, term, members } = roster;
  const [announcements, recognitions] = await Promise.all([
    listCommitteeAnnouncements(committee.id, 6, await canReadCreativeBoard(actor, committee.id)),
    term
      ? listRecognitionsByPeople(
          members.map((p) => p.personId),
          term.id,
        )
      : null,
  ]);
  const sections: MobileSection[] = [
    {
      id: "committee",
      style: "feature",
      rows: [
        {
          id: "presentation",
          title: committee.name,
          image: committee.logoKey ? `/logos/committees/${committee.logoKey}.svg` : undefined,
          markdown: committee.presentation || t("T-310"),
        },
        ...(committee.contactUrl ? [link(committee.contactUrl, t("T-024"))] : []),
        ...(term && members.some((m) => m.personId === actor.personId)
          ? [link(`${committees}/${slug}/muro`, t("T-4967", { comité: committee.name }))]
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
    rows: members.length
      ? members.map((p) => ({
          id: p.personId,
          title: p.fullName,
          avatar: true,
          image: p.photoAssetId ? mediaUrl(p.photoAssetId, 480) : undefined,
          meta: estadoEtiqueta(p.status),
          detail: [
            cargoEnComite(p, committee.name),
            ...(recognitions?.get(p.personId) ?? [])
              .filter((r) => r.announcementId && r.kind === "MEMBER_OF_MONTH")
              .map((r) => t("T-703", { mes: monthName(r.month) })),
          ].join(" · "),
        }))
      : [textRow("empty", t("T-384"))],
  });
  return { title: committee.name, subtitle: term?.code, sections };
}
