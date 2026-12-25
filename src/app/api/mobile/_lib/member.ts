import { adminAreaRoles } from "@/app/_authz/admin-area";
import { noticeText } from "@/app/app/_ui/avisos";
import { loadMemberHome } from "@/app/app/_ui/home-data";
import { agendaItems } from "@/app/app/_ui/MemberAgenda";
import { cargoEnComite } from "@/app/app/_ui/PersonaTarjeta";
import { TODO_KINDS } from "@/app/app/_ui/today-items";
import { getEnv } from "@/env";
import { INBOX_FILTER_KEYS, kindFilter, listInbox } from "@/modules/comms";
import { excerpt } from "@/modules/content";
import { findUpcomingEditionsForMembers } from "@/modules/events";
import { findOpenRegistrationForm, isRegistered } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import {
  BOOSTER_KINDS,
  balanceFor,
  CHALLENGE_KINDS,
  COLLECTIVE_GOAL_METRICS,
  dayKeyFor,
  gameEditionFor,
  listAchievementsForPerson,
  listApplauseReceived,
  listMemberAgenda,
  type MemberChallengeCard,
  windowState,
} from "@/modules/participation";
import { FAMILY_ELEMENT } from "@/modules/participation/components/badge-element";
import { canParticipate, getMyMembership } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateRange, formatDateTime, formatTime } from "@/shared/lib/dates";
import { link, type MobileRow, type MobileScreen, type MobileSection, textRow } from "./model";
import { challengeRow } from "./rewards-challenges";

async function upcoming(termId: string | undefined, limit: number, now: Date) {
  const [occasions, editions] = await Promise.all([
    termId ? listMemberAgenda(termId, now, limit) : [],
    findUpcomingEditionsForMembers(limit, now),
  ]);
  return agendaItems(occasions, editions);
}
function agendaDayFormatter() {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
function agendaLink(
  item: Awaited<ReturnType<typeof upcoming>>[number],
  now: Date,
  dayHeading: Intl.DateTimeFormat = agendaDayFormatter(),
): MobileRow {
  const open = item.occasion && windowState(item.occasion, now) === "OPEN";
  const range = formatDateRange(item.startsAt, item.endsAt);
  return {
    id: item.key,
    title: item.title,
    meta: item.label,
    agenda: {
      day: dayHeading.format(item.startsAt),
      time: formatTime(item.startsAt),
      location: item.location,
      range,
    },
    ...(item.occasion ? { badge: { label: open ? t("T-553") : t("T-554"), active: !!open } } : {}),
    detail: [range, item.location].filter(Boolean).join(" · "),
    href: `/app/agenda?actividad=${item.key}`,
  };
}
export async function agendaScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const term = await getCurrentTerm();
  const now = new Date();
  const items = await upcoming(term?.id, 100, now);
  const selected = url.searchParams.get("actividad");
  const item = items.find((i) => i.key === selected);
  const allowed = canParticipate(actor.membershipStatus);
  if (item) {
    const rows: MobileRow[] = [
      textRow("when", formatDateRange(item.startsAt, item.endsAt), item.location),
    ];
    if (item.occasion?.kind === "ASSEMBLY") rows.push(textRow("mandatory", t("T-556")));
    if (item.edition?.audience === "MEMBERS") rows.push(textRow("members", t("T-380")));
    if (item.description) rows.push({ id: "description", title: "", markdown: item.description });
    if (item.occasion) {
      if (item.occasion.category === "ATHLETIC_MATCH")
        rows.push(link(`/app/deportes/${item.occasion.id}`, t("T-5235")));
      rows.push(
        textRow(
          "window",
          t("T-1684"),
          formatDateRange(item.occasion.checkInOpensAt, item.occasion.checkInClosesAt),
        ),
      );
      if (allowed && windowState(item.occasion, now) === "OPEN")
        rows.push({ ...link(`/a/${item.occasion.publicId}`, t("T-1670")), primary: true });
      if (now < item.occasion.checkInOpensAt)
        rows.push(
          textRow("upcoming", t("T-1671", { fecha: formatDateTime(item.occasion.checkInOpensAt) })),
        );
    } else if (item.edition) {
      const registration = allowed ? await findOpenRegistrationForm(item.edition.id, now) : null;
      if (registration)
        rows.push(
          (await isRegistered(item.edition.id, actor.personId))
            ? textRow("registered", t("T-869"))
            : link(`/f/${registration.slug}`, t("T-019")),
        );
      if (allowed && item.edition.registrationUrl)
        rows.push(link(item.edition.registrationUrl, t("T-020")));
      if (item.edition.audience === "PUBLIC")
        rows.push(link(`/eventos/${item.edition.event.slug}/${item.edition.slug}`, t("T-1685")));
    }
    return { title: item.title, subtitle: item.label, sections: [{ id: item.key, rows }] };
  }
  const dayHeading = agendaDayFormatter();
  return {
    title: t("T-1661"),
    subtitle: t("T-1672"),
    sections: [
      ...(selected ? [{ id: "missing", rows: [textRow("message", t("T-1687"))] }] : []),
      {
        id: "agenda",
        rows: items.length
          ? items.map((activity) => agendaLink(activity, now, dayHeading))
          : [textRow("empty", t("T-1681"))],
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
      audience: tLabels("T-2411", ["ALL", "NEW", "VETERAN", "COMMITTEES"] as const)[card.audience],
      state: tLabels("T-2511", ["DRAFT", "SCHEDULED", "OPEN", "CLOSED", "CANCELLED"] as const)[
        card.state
      ],
      status: {
        label: tLabels("T-2410", [
          "AVAILABLE",
          "SENT",
          "PENDING",
          "COMPLETED",
          "REJECTED",
          "EXPIRED",
        ] as const)[card.status],
        tone: tones[card.status],
      },
      closing: t("T-2412", { fecha: formatDateTime(card.closesAt) }),
      prize: t("T-2413", { n: card.rewardPoints ?? card.basePoints }),
      notes: [
        card.pendingPoints != null &&
          card.status === "PENDING" &&
          t("T-2572", { n: card.pendingPoints }),
        card.basePoints > 0 && t("T-2414"),
        card.campaignPercent > 0 &&
          t("T-2416", {
            n: card.campaignPercent,
            fecha: formatDateTime(card.campaignEndsAt ?? card.closesAt),
          }),
        card.boosterKind &&
          t("T-2415", { booster: tLabels("T-2451", BOOSTER_KINDS)[card.boosterKind] }),
      ].filter((note): note is string => typeof note === "string"),
    },
  };
}

export async function homeScreen(actor: Actor): Promise<MobileScreen> {
  const {
    mine,
    unread,
    announcements,
    participationAllowed: allowed,
    saldo: balance,
    siguiente,
    todo,
    pendingSteps,
    doneSteps,
    allDone,
    showPermanence,
    permanence,
    committeeNames,
    teams,
    goal,
    nextChallenge,
  } = await loadMemberHome(actor);
  const term = mine.term;
  const [next, tasks, games] = tList("T-4890");
  const labels = tLabels("T-4891", TODO_KINDS);
  const [bell, one, many] = tList("T-4889");
  const home = {
    unread,
    unreadLabel: unread ? (unread === 1 ? one : many).replace("{n}", String(unread)) : bell,
    ...(term ? { balance: { label: t("T-065", { n: balance }), linkLabel: t("T-555") } } : {}),
  };
  const sections: MobileSection[] = [];
  if (siguiente) {
    const now = new Date();
    const rows = [agendaLink(siguiente, now)];
    if (allowed && siguiente.occasion && windowState(siguiente.occasion, now) === "OPEN")
      rows.push({ ...link(`/a/${siguiente.occasion.publicId}`, t("T-1670")), primary: true });
    sections.push({
      id: "next",
      title: next,
      link: { title: t("T-1667"), href: "/app/agenda" },
      rows,
    });
  }
  const taskRows: MobileRow[] = [
    ...pendingSteps.map((s) => ({
      id: s.key,
      title: s.label,
      action: {
        id: "onboarding",
        label: t("T-377"),
        values: { termId: term?.id ?? "", stepKey: s.key },
      },
    })),
    ...todo.map((s) => ({
      id: s.id,
      title: labels[s.kind].replace("{asunto}", s.subject),
      href: s.href,
      meta: s.due ? t("T-4892", { fecha: formatDate(s.due) }) : undefined,
    })),
  ];
  if (taskRows.length)
    sections.push({
      id: "tasks",
      title: tasks,
      ...(pendingSteps.length ? { description: t("T-066") } : {}),
      rows: taskRows,
    });
  if (doneSteps.length)
    sections.push({
      id: "done",
      title: allDone ? t("T-1682") : t("T-1677", { n: doneSteps.length }),
      rows: doneSteps.map((step) => textRow(step.key, step.label)),
    });
  if (showPermanence && permanence) {
    const rows: MobileRow[] = [];
    const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;
    for (const group of teams?.get(actor.personId) ?? [])
      rows.push(
        textRow(
          group.groupId + "-" + group.label,
          group.label,
          tLabels("T-750", EVALUATIONS)[group.evaluation],
        ),
      );
    for (const notice of permanence.notices)
      rows.push({
        id: [notice.kind, notice.committeeId, notice.occasionId].join("-"),
        title: noticeText(notice, committeeNames),
        noticeTone:
          notice.kind === "NO_ALCANZA" || notice.kind === "MANDATORY_ASSEMBLY" ? "warning" : "info",
        href: ["EVALUATIONS_PENDING", "EVALUATION_WINDOW_OPENED"].includes(notice.kind)
          ? "/admin/permanencia/evaluaciones"
          : undefined,
      });
    for (const item of permanence.result.results) {
      const comité = committeeNames.get(item.committeeId) ?? "";
      const n = Math.round(item.total);
      rows.push({
        ...textRow(item.committeeId, t("T-064", { comité, n, umbral: item.threshold })),
        progress: {
          value: item.total,
          max: Math.max(item.threshold, permanence.result.generalMax + item.committeeMax, 1),
          threshold: item.threshold,
          label: comité,
          valueLabel: t("T-706", { n, umbral: item.threshold }),
        },
      });
    }
    rows.push(link("/app/permanencia", t("T-699")));
    sections.push({ id: "permanencia", title: t("T-110"), rows });
  }
  if (announcements.length)
    sections.push({
      id: "board",
      title: t("T-301"),
      rows: announcements.map((a) => ({
        ...link(`/app/cartelera/${a.id}`, a.title, excerpt(a.body, 160)),
        meta: formatDate(a.publishedAt),
      })),
    });
  if (goal) {
    const [title, done] = tList("T-4975");
    sections.push({
      id: "goal",
      title,
      rows: [
        {
          id: goal.id,
          title: goal.title,
          progress: {
            value: Math.min(goal.progress, goal.target),
            max: goal.target,
            label: goal.title,
          },
          detail: [
            t("T-4976", { n: goal.progress, meta: goal.target }),
            tLabels("T-4977", COLLECTIVE_GOAL_METRICS)[goal.metric],
            goal.done ? done : "",
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ],
    });
  }
  if (allowed) {
    const today = link(
      "/app/juegos",
      t("T-4893"),
      t("T-4894", { n: gameEditionFor(dayKeyFor(new Date())) }),
    );
    sections.push({
      id: "games",
      title: games,
      rows: nextChallenge ? [homeChallengeRow(nextChallenge), today] : [today],
    });
  }
  if (mine.committees.length)
    sections.push({
      id: "committees",
      title: t("T-375"),
      rows: mine.committees.map((c) =>
        link(`/app/comites/${c.committeeSlug}`, c.committeeName, cargoEnComite(c, c.committeeName)),
      ),
    });
  return {
    title: t("T-060", { "nombre preferido": actor.name }),
    subtitle: term?.code,
    home,
    sections,
  };
}

export async function profileScreen(actor: Actor): Promise<MobileScreen> {
  const [mine, roles, badges, applause] = await Promise.all([
    getMyMembership(actor.personId),
    adminAreaRoles(actor),
    listAchievementsForPerson(actor.personId),
    listApplauseReceived(actor.personId, 5),
  ]);
  const [
    ,
    ,
    comites,
    personas,
    egresados,
    gh,
    permanencia,
    solicitudes,
    convocatorias,
    normativa,
    carnet,
    ajustes,
    ,
    fotos,
  ] = tList("T-061");
  const [trayectoria, empalme, semestre] = tList("T-4953");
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
          emblem: {
            element: FAMILY_ELEMENT[b.badge.family],
            level: b.badge.level,
            unlocked: true,
          },
        })),
        link("/app/gh-points/coleccion", collection),
      ],
    });
  sections.push({
    id: "applause",
    title: applauseTitle,
    rows: [
      ...(applause.length
        ? applause.map((a) => textRow(a.id, a.fromName, a.message))
        : [textRow("empty", empty)]),
      ...mine.committees.map((c) =>
        link(`/app/comites/${c.committeeSlug}/muro`, t("T-4967", { comité: c.committeeName })),
      ),
    ],
  });
  sections.push({
    id: "participation",
    title: t("T-1665"),
    rows: [
      link("/app/gh-points", gh, balance !== null ? t("T-5057", { n: balance }) : undefined),
      link("/app/permanencia", permanencia),
      link("/app/yo/trayectoria", trayectoria),
      link("/app/yo/empalme", empalme),
      link("/app/semestre", semestre),
      link("/app/solicitudes", solicitudes),
      link("/app/convocatorias", convocatorias),
      link("/app/carnet", carnet),
      link("/app/pronosticos", tList("T-5150")[0]),
      link("/app/mercadeo", tList("T-5186")[0]),
      link("/app/coordinacion", tList("T-5195")[0]),
      link("/app/inventario", t("T-4300")),
      link("/app/normativa", normativa),
    ],
  });
  sections.push({
    id: "community",
    title: t("T-1664"),
    rows: [
      link("/app/comites", comites),
      link("/app/personas", personas),
      link("/app/disponibilidad", t("T-4600")),
      link("/app/egresados", egresados),
      link("/app/padrinos", tList("T-5008")[2]),
      link("/app/oportunidades", tList("T-5008")[1]),
      link("/app/directorio-institucional", tList("T-5141")[0]),
      link("/app/fotos", fotos),
    ],
  });
  sections.push({
    id: "account",
    title: t("T-1666"),
    rows: [
      link("/app/ajustes", ajustes),
      ...(roles.any ? [link("/admin/campo", tList("T-4909")[0]), link("/admin", t("T-236"))] : []),
    ],
  });
  return { title: actor.name, subtitle: mine.term?.code, sections };
}

export async function inboxScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const filter = INBOX_FILTER_KEYS.find((k) => k === url.searchParams.get("tipo")) ?? null;
  const items = await listInbox(actor.personId, filter);
  const [title, subtitle] = tList("T-4884"),
    [all, mark, unread] = tList("T-4887"),
    [empty, emptyText] = tList("T-4888");
  const labels = tLabels("T-4886", INBOX_FILTER_KEYS);
  const base = "/app/avisos";
  return {
    title,
    subtitle,
    sections: [
      {
        id: "filters",
        title: t("T-4885"),
        rows: [
          link(base, all),
          ...INBOX_FILTER_KEYS.map((k) => link(`${base}?tipo=${k}`, labels[k])),
        ],
      },
      ...(items.some((i) => !i.readAt)
        ? [
            {
              id: "mark",
              rows: [{ id: "all", title: mark, action: { id: "inbox.read", label: mark } }],
            },
          ]
        : []),
      {
        id: "messages",
        rows: items.length
          ? items.map((i) => ({
              id: i.id,
              title: i.title,
              detail: i.body ?? undefined,
              meta: [
                i.readAt ? null : unread,
                labels[kindFilter(i.kind)],
                formatDateTime(i.createdAt),
              ]
                .filter(Boolean)
                .join(" · "),
              action: { id: "inbox.open", label: i.title, values: { id: i.id } },
            }))
          : [textRow("empty", empty, emptyText)],
      },
    ],
  };
}
