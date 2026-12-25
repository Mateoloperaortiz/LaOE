import { adminAreaRoles } from "@/app/_authz/admin-area";
import { asksForEvaluation, isUrgentNotice, noticeText } from "@/app/_lib/notices";
import { roleInCommittee } from "@/app/_lib/person-labels";
import { TODO_KINDS } from "@/app/_lib/todo-items";
import { loadAgenda } from "@/app/_reads/agenda";
import { loadMemberHome, type MemberHome } from "@/app/_reads/member-home";
import { getEnv } from "@/env";
import {
  INBOX_FILTER_KEYS,
  kindFilter,
  listInbox,
  markInboxRead,
  openInboxItem,
} from "@/modules/comms";
import { excerpt } from "@/modules/content";
import { markOnboardingStepAs } from "@/modules/crm";
import { findOpenRegistrationForm, isRegistered } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import {
  balanceFor,
  CHALLENGE_AUDIENCES,
  CHALLENGE_KINDS,
  CHALLENGE_STATES,
  challengePrize,
  gameEditionFor,
  listAchievementsForPerson,
  listApplauseReceived,
  MEMBER_CHALLENGE_STATES,
  type MemberChallengeCard,
  windowState,
} from "@/modules/participation";
import { challengeNotes } from "@/modules/participation/components/ChallengeCard";
import { canParticipate, getCurrentCommittees } from "@/modules/people";
import { evaluationLabel } from "@/modules/permanence";
import { t, tLabels, tList } from "@/shared/copy";
import { formatCount } from "@/shared/copy/format";
import { formatDate, formatDateRange, formatDateTime, formatTime } from "@/shared/lib/dates";
import { dayKeyFor } from "@/shared/lib/dates-pure";
import { commandAt, invalid } from "./commands";
import {
  actionRow,
  dots,
  emblem,
  filledSection,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  rowsOr,
  textRow,
} from "./model";
import { challengeRow } from "./rewards-challenges";
import { goalDetail } from "./wall";

type Agenda = Awaited<ReturnType<typeof loadAgenda>>[number];

function agendaDayFormatter() {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
function agendaLink(item: Agenda, now: Date, dayHeading = agendaDayFormatter()): MobileRow {
  const { occasion, location } = item;
  const open = !!occasion && windowState(occasion, now) === "OPEN";
  const range = formatDateRange(item.startsAt, item.endsAt);
  return {
    id: item.key,
    title: item.title,
    meta: item.label,
    agenda: {
      day: dayHeading.format(item.startsAt),
      time: formatTime(item.startsAt),
      location,
      range,
    },
    ...(occasion ? { badge: { label: t(open ? "T-553" : "T-554"), active: open } } : {}),
    detail: dots(range, location),
    href: `/app/agenda?actividad=${item.key}`,
  };
}
/** El registro de asistencia, mientras la ventana esté abierta. */
function checkInRows({ occasion }: Agenda, now: Date): MobileRow[] {
  return occasion && windowState(occasion, now) === "OPEN"
    ? [{ ...link(`/a/${occasion.publicId}`, t("T-1670")), primary: true }]
    : [];
}
function occasionRows(
  item: Agenda,
  occasion: NonNullable<Agenda["occasion"]>,
  allowed: boolean,
  now: Date,
): MobileRow[] {
  const { checkInOpensAt, checkInClosesAt } = occasion;
  return [
    ...(occasion.category === "ATHLETIC_MATCH"
      ? [link(`/app/deportes/${occasion.id}`, t("T-5235"))]
      : []),
    textRow("window", t("T-1684"), formatDateRange(checkInOpensAt, checkInClosesAt)),
    ...(allowed ? checkInRows(item, now) : []),
    ...(now < checkInOpensAt
      ? [textRow("upcoming", t("T-1671", { fecha: formatDateTime(checkInOpensAt) }))]
      : []),
  ];
}
async function editionRows(
  actor: Actor,
  edition: NonNullable<Agenda["edition"]>,
  allowed: boolean,
  now: Date,
): Promise<MobileRow[]> {
  const rows: MobileRow[] = [];
  const registration = allowed ? await findOpenRegistrationForm(edition.id, now) : null;
  if (registration)
    rows.push(
      (await isRegistered(edition.id, actor.personId))
        ? textRow("registered", t("T-869"))
        : link(`/f/${registration.slug}`, t("T-019")),
    );
  if (allowed && edition.registrationUrl) rows.push(link(edition.registrationUrl, t("T-020")));
  if (edition.audience === "PUBLIC")
    rows.push(link(`/eventos/${edition.event.slug}/${edition.slug}`, t("T-1685")));
  return rows;
}
async function activityScreen(
  actor: Actor,
  item: Agenda,
  allowed: boolean,
  now: Date,
): Promise<MobileScreen> {
  const rows = [textRow("when", formatDateRange(item.startsAt, item.endsAt), item.location)];
  if (item.occasion?.kind === "ASSEMBLY") rows.push(textRow("mandatory", t("T-556")));
  if (item.edition?.audience === "MEMBERS") rows.push(textRow("members", t("T-380")));
  if (item.description) rows.push({ id: "description", title: "", markdown: item.description });
  rows.push(
    ...(item.occasion
      ? occasionRows(item, item.occasion, allowed, now)
      : await editionRows(actor, item.edition, allowed, now)),
  );
  return { title: item.title, subtitle: item.label, sections: [{ id: item.key, rows }] };
}
export async function agendaScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const now = new Date();
  const items = await loadAgenda(now);
  const selected = url.searchParams.get("actividad");
  const item = items.find((i) => i.key === selected);
  const allowed = canParticipate(actor.membershipStatus);
  if (item) return activityScreen(actor, item, allowed, now);
  const dayHeading = agendaDayFormatter();
  return {
    title: t("T-1661"),
    subtitle: t("T-1672"),
    sections: [
      ...(selected ? [{ id: "missing", rows: [textRow("message", t("T-1687"))] }] : []),
      {
        id: "agenda",
        rows: rowsOr(
          items.map((activity) => agendaLink(activity, now, dayHeading)),
          t("T-1681"),
        ),
      },
      {
        id: "availability",
        rows: [
          link("/app/deportes", t("T-5225")),
          link("/app/disponibilidad", t("T-4600")),
          ...(allowed ? [link("/app/ajustes/calendario", t("T-308"))] : []),
        ],
      },
    ],
  };
}

function homeChallengeRow(card: MemberChallengeCard): MobileRow {
  const tones = {
    AVAILABLE: "paper",
    SENT: "sky",
    PENDING: "sky",
    COMPLETED: "yellow",
    REJECTED: "orange",
    EXPIRED: "orange",
  } as const;
  return {
    ...challengeRow(card),
    challengePreview: {
      kind: tLabels("T-2409", CHALLENGE_KINDS)[card.kind],
      audience: tLabels("T-2411", CHALLENGE_AUDIENCES)[card.audience],
      state: tLabels("T-2511", CHALLENGE_STATES)[card.state],
      status: {
        label: tLabels("T-2410", MEMBER_CHALLENGE_STATES)[card.status],
        tone: tones[card.status],
      },
      closing: t("T-2412", { fecha: formatDateTime(card.closesAt) }),
      prize: t("T-2413", { n: challengePrize(card) }),
      notes: Object.values(challengeNotes(card)).filter((note) => typeof note === "string"),
    },
  };
}

function nextSection(item: Agenda, allowed: boolean): MobileSection {
  const now = new Date();
  return {
    id: "next",
    title: tList("T-4890")[0],
    link: { title: t("T-1667"), href: "/app/agenda" },
    rows: [agendaLink(item, now), ...(allowed ? checkInRows(item, now) : [])],
  };
}

function tasksSection({ mine, pendingSteps, todo }: MemberHome): MobileSection[] {
  const labels = tLabels("T-4891", TODO_KINDS);
  const rows: MobileRow[] = [
    ...pendingSteps.map((s) =>
      actionRow(s.key, s.label, {
        id: "onboarding",
        label: t("T-377"),
        values: { termId: mine.term?.id ?? "", stepKey: s.key },
      }),
    ),
    ...todo.map((s) => ({
      id: s.id,
      title: labels[s.kind].replace("{asunto}", s.subject),
      href: s.href,
      meta: s.due ? t("T-4892", { fecha: formatDate(s.due) }) : undefined,
    })),
  ];
  if (!rows.length) return [];
  return [
    {
      id: "tasks",
      title: tList("T-4890")[1],
      ...(pendingSteps.length ? { description: t("T-066") } : {}),
      rows,
    },
  ];
}

function permanenceSection(personId: string, home: MemberHome): MobileSection[] {
  const { showPermanence, permanence, committeeNames, teams } = home;
  if (!showPermanence || !permanence) return [];
  const { result, notices } = permanence;
  const rows: MobileRow[] = [
    ...(teams?.get(personId) ?? []).map((group) =>
      textRow(`${group.groupId}-${group.label}`, group.label, evaluationLabel(group.evaluation)),
    ),
    ...notices.map((notice) => ({
      id: [notice.kind, notice.committeeId, notice.occasionId].join("-"),
      title: noticeText(notice, committeeNames),
      noticeTone: isUrgentNotice(notice) ? ("warning" as const) : ("info" as const),
      href: asksForEvaluation(notice) ? "/admin/permanencia/evaluaciones" : undefined,
    })),
    ...result.results.map((item) => {
      const committeeName = committeeNames.get(item.committeeId) ?? "";
      const { threshold } = item;
      const n = Math.round(item.total);
      return {
        ...textRow(item.committeeId, t("T-064", { comité: committeeName, n, umbral: threshold })),
        progress: {
          value: item.total,
          max: Math.max(threshold, result.generalMax + item.committeeMax, 1),
          threshold,
          label: committeeName,
          valueLabel: t("T-706", { n, umbral: threshold }),
        },
      };
    }),
    link("/app/permanencia", t("T-699")),
  ];
  return [{ id: "permanencia", title: t("T-110"), rows }];
}

function goalSection(goal: NonNullable<MemberHome["goal"]>): MobileSection {
  return {
    id: "goal",
    title: tList("T-4975")[0],
    rows: [
      {
        id: goal.id,
        title: goal.title,
        progress: {
          value: Math.min(goal.progress, goal.target),
          max: goal.target,
          label: goal.title,
        },
        detail: goalDetail(goal),
      },
    ],
  };
}

function gamesSection(challenge: MemberHome["nextChallenge"]): MobileSection {
  const edition = gameEditionFor(dayKeyFor(new Date()));
  return {
    id: "games",
    title: tList("T-4890")[2],
    rows: [
      ...(challenge ? [homeChallengeRow(challenge)] : []),
      link("/app/juegos", t("T-4893"), t("T-4894", { n: edition })),
    ],
  };
}

export async function homeScreen(actor: Actor): Promise<MobileScreen> {
  const data = await loadMemberHome(actor);
  const { mine, unread, announcements, participationAllowed: allowed, doneSteps, goal } = data;
  const { term, committees } = mine;
  const [bell, one, other] = tList("T-4889");
  return {
    title: t("T-060", { "nombre preferido": actor.name }),
    subtitle: term?.code,
    home: {
      unread,
      unreadLabel: unread ? formatCount(unread, { one, other }) : bell,
      ...(term
        ? { balance: { label: t("T-065", { n: data.balance }), linkLabel: t("T-555") } }
        : {}),
    },
    sections: [
      ...(data.nextItem ? [nextSection(data.nextItem, allowed)] : []),
      ...tasksSection(data),
      ...filledSection(
        "done",
        data.allDone ? t("T-1682") : t("T-1677", { n: doneSteps.length }),
        doneSteps.map((step) => textRow(step.key, step.label)),
      ),
      ...permanenceSection(actor.personId, data),
      ...filledSection(
        "board",
        t("T-301"),
        announcements.map((a) => ({
          ...link(`/app/cartelera/${a.id}`, a.title, excerpt(a.body, 160)),
          meta: formatDate(a.publishedAt),
        })),
      ),
      ...(goal ? [goalSection(goal)] : []),
      ...(allowed ? [gamesSection(data.nextChallenge)] : []),
      ...filledSection(
        "committees",
        t("T-375"),
        committees.map((c) =>
          link(
            `/app/comites/${c.committeeSlug}`,
            c.committeeName,
            roleInCommittee(c, c.committeeName),
          ),
        ),
      ),
    ],
  };
}

export async function profileScreen(actor: Actor): Promise<MobileScreen> {
  const [mine, roles, badges, applause] = await Promise.all([
    getCurrentCommittees(actor.personId),
    adminAreaRoles(actor),
    listAchievementsForPerson(actor.personId),
    listApplauseReceived(actor.personId, 5),
  ]);
  const [
    ,
    ,
    committees,
    people,
    alumni,
    points,
    permanence,
    requests,
    calls,
    regulations,
    card,
    settings,
    ,
    photos,
  ] = tList("T-061");
  const [trajectory, handover, semester] = tList("T-4953");
  const [badgeTitle, collection] = tList("T-4946");
  const [applauseTitle, empty] = tList("T-4974");
  const balance = mine.term ? await balanceFor(actor.personId, mine.term.id) : null;
  const sections: MobileSection[] = [];
  if (badges.length)
    sections.push({
      id: "badges",
      title: badgeTitle,
      rows: [
        ...badges.slice(0, 6).map((b) => ({
          ...textRow(b.id, b.badge.name),
          emblem: emblem(b.badge, { unlocked: true }),
        })),
        link("/app/gh-points/coleccion", collection),
      ],
    });
  sections.push({
    id: "applause",
    title: applauseTitle,
    rows: [
      ...rowsOr(
        applause.map((a) => textRow(a.id, a.fromName, a.message)),
        empty,
      ),
      ...mine.committees.map((c) =>
        link(`/app/comites/${c.committeeSlug}/muro`, t("T-4967", { comité: c.committeeName })),
      ),
    ],
  });
  sections.push({
    id: "participation",
    title: t("T-1665"),
    rows: [
      link("/app/gh-points", points, balance !== null ? t("T-5057", { n: balance }) : undefined),
      link("/app/permanencia", permanence),
      link("/app/yo/trayectoria", trajectory),
      link("/app/yo/empalme", handover),
      link("/app/semestre", semester),
      link("/app/solicitudes", requests),
      link("/app/convocatorias", calls),
      link("/app/carnet", card),
      link("/app/pronosticos", tList("T-5150")[0]),
      link("/app/mercadeo", tList("T-5186")[0]),
      link("/app/coordinacion", tList("T-5195")[0]),
      link("/app/inventario", t("T-4300")),
      link("/app/normativa", regulations),
    ],
  });
  sections.push({
    id: "community",
    title: t("T-1664"),
    rows: [
      link("/app/comites", committees),
      link("/app/personas", people),
      link("/app/disponibilidad", t("T-4600")),
      link("/app/egresados", alumni),
      link("/app/padrinos", tList("T-5008")[2]),
      link("/app/oportunidades", tList("T-5008")[1]),
      link("/app/directorio-institucional", tList("T-5141")[0]),
      link("/app/fotos", photos),
    ],
  });
  sections.push({
    id: "account",
    title: t("T-1666"),
    rows: [
      link("/app/ajustes", settings),
      ...(roles.any ? [link("/admin/campo", tList("T-4909")[0]), link("/admin", t("T-236"))] : []),
    ],
  });
  return { title: actor.name, subtitle: mine.term?.code, sections };
}

const inboxPath = "/app/avisos";
export async function inboxScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const filter = INBOX_FILTER_KEYS.find((k) => k === url.searchParams.get("tipo")) ?? null;
  const items = await listInbox(actor.personId, filter);
  const [title, subtitle] = tList("T-4884");
  const [all, mark, unread] = tList("T-4887");
  const [empty, emptyText] = tList("T-4888");
  const labels = tLabels("T-4886", INBOX_FILTER_KEYS);
  return {
    title,
    subtitle,
    sections: [
      {
        id: "filters",
        title: t("T-4885"),
        rows: [
          link(inboxPath, all),
          ...INBOX_FILTER_KEYS.map((k) => link(`${inboxPath}?tipo=${k}`, labels[k])),
        ],
      },
      ...(items.some((i) => !i.readAt)
        ? [
            {
              id: "mark",
              rows: [actionRow("all", mark, { id: "inbox.read", label: mark })],
            },
          ]
        : []),
      {
        id: "messages",
        rows: items.length
          ? items.map((i) => ({
              id: i.id,
              title: i.title,
              detail: i.body,
              meta: dots(
                !i.readAt && unread,
                labels[kindFilter(i.kind)],
                formatDateTime(i.createdAt),
              ),
              action: { id: "inbox.open", label: i.title, values: { id: i.id } },
            }))
          : [textRow("empty", empty, emptyText)],
      },
    ],
  };
}

export const memberCommands: Record<string, MobileCommand> = {
  "inbox.read": {
    path: inboxPath,
    async run(actor) {
      await markInboxRead(actor.personId);
      return inboxPath;
    },
  },
  "inbox.open": {
    path: inboxPath,
    async run(actor, values) {
      if (!values.id) throw invalid();
      return (await openInboxItem(actor.personId, values.id))?.href ?? inboxPath;
    },
  },
  onboarding: commandAt("/app", async (who, values) => {
    if (!values.termId || !values.stepKey || values.stepKey.length > 40) throw invalid();
    await markOnboardingStepAs(who, values.termId, values.stepKey);
  }),
};
