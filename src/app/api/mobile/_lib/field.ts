import "server-only";
import { revalidatePath } from "next/cache";
import { adminAreaRoles } from "@/app/_authz/admin-area";
import { canOperateOccasion } from "@/app/_authz/occasion";
import { actorContext } from "@/app/_lib/actor";
import { getFieldDay, isLate } from "@/app/admin/campo/data";
import { decideRequestAs, getRequest } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { decideCheckInAs, getOccasion, hostCheckInAs, listCheckIns } from "@/modules/participation";
import { occasionStatusCell } from "@/modules/participation/admin";
import { getPeopleByIds, searchMembersByName } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { formatDateRange, formatTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { deliveryPath } from "./field-operations";
import { dots, link, type MobileCommand, type MobileScreen, type MobileSection } from "./model";

const base = "/admin/campo";
const hostPath = (id: string) => `/admin/ocasiones/${id}/anfitrion`;
export async function fieldOccasion(actor: Actor, id: string) {
  if (!/^[a-z0-9-]{1,64}$/.test(id)) return null;
  const [occasion, roles] = await Promise.all([getOccasion(id), adminAreaRoles(actor)]);
  return occasion && roles.any && (await canOperateOccasion(actor, occasion)) ? occasion : null;
}
/** Se registra a mano con la actividad abierta; ADMIN también después de cerrarla. */
export function canRegister(actor: Actor, occasion: { status: string }) {
  return occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
}
type FieldDay = Awaited<ReturnType<typeof getFieldDay>>;
type Roles = Awaited<ReturnType<typeof adminAreaRoles>>;

function excusesSection(rows: FieldDay["excuses"]["rows"]): MobileSection[] {
  if (!rows.length) return [];
  const [excuses, approve, see] = tList("T-4912");
  return [
    {
      id: "excuses",
      title: excuses,
      rows: rows.flatMap((row) => [
        {
          ...link(`/admin/solicitudes?solicitud=${row.id}`, row.personName, row.detail),
          meta: see,
        },
        ...(isLate(row.payload)
          ? []
          : [
              {
                id: `${row.id}-approve`,
                title: approve,
                detail: row.personName,
                action: { id: "field.excuse", label: approve, values: { requestId: row.id } },
              },
            ]),
      ]),
    },
  ];
}
function gamesSection(competitions: Roles["competitions"]): MobileSection[] {
  if (!competitions.length) return [];
  const [games, score, judge] = tList("T-4913");
  return [
    {
      id: "games",
      title: games,
      rows: competitions.flatMap((item) => [
        ...(item.operator
          ? [link(`/admin/the-games/${item.competitionId}`, item.name, score)]
          : []),
        ...(item.judgeBaseIds.length
          ? [link(`/admin/the-games/${item.competitionId}/juez`, item.name, judge)]
          : []),
      ]),
    },
  ];
}
function deliveriesSection(reservations: FieldDay["porEntregar"]): MobileSection[] {
  if (!reservations.length) return [];
  const [inventory, deliver, receive] = tList("T-5070");
  return [
    {
      id: "inventory",
      title: inventory,
      rows: reservations.map((row) => ({
        ...link(`${deliveryPath}?reserva=${row.id}`, row.scopeLabel),
        detail: [
          row.collectorName,
          formatDateRange(row.status === "OUT" ? row.endsAt : row.startsAt, null),
          row.status === "OUT" ? receive : deliver,
        ].join(" · "),
      })),
    },
  ];
}
export async function fieldScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  const host = /^\/admin\/ocasiones\/([a-z0-9-]{1,64})\/anfitrion$/.exec(url.pathname);
  if (host?.[1])
    return hostScreen(actor, host[1], url.searchParams.get("q")?.trim().slice(0, 160) ?? "");
  if (url.pathname !== base) return null;
  const roles = await adminAreaRoles(actor);
  if (!roles.any) return null;
  const d = await getFieldDay(roles);
  const [title, subtitle] = tList("T-4909");
  const [occasions, scan, consoleTitle] = tList("T-4910");
  const sections: MobileSection[] = [];
  if (d.operable.length)
    sections.push({
      id: "occasions",
      title: occasions,
      rows: d.operable.flatMap((row, index) => [
        {
          ...link(hostPath(row.id), row.title),
          meta: occasionStatusCell(row.status).text,
          detail: dots(
            formatDateRange(row.startsAt, row.endsAt),
            row.location,
            t("T-4911", { n: d.counts[index]?.approved ?? 0, p: d.counts[index]?.pending ?? 0 }),
            scan,
          ),
        },
        link(`/admin/ocasiones/${row.id}`, consoleTitle, row.title),
      ]),
    });
  sections.push(
    ...excusesSection(d.excuses.rows),
    ...gamesSection(roles.competitions),
    ...deliveriesSection([...d.porEntregar, ...d.porRecibir]),
  );
  if (d.nothing) sections.push({ id: "empty", rows: [{ id: "today", title: t("T-4914") }] });
  return {
    title,
    subtitle,
    sections,
    ...(d.onlyOpen
      ? { links: [{ id: "scan", href: hostPath(d.onlyOpen.id), title: t("T-4915") }] }
      : {}),
  };
}
async function hostScreen(actor: Actor, id: string, q: string): Promise<MobileScreen | null> {
  const occasion = await fieldOccasion(actor, id);
  if (!occasion) return null;
  const registers = canRegister(actor, occasion);
  const [results, recent, pending] = await Promise.all([
    q && registers ? searchMembersByName(q) : [],
    listCheckIns(id, ["APPROVED"]),
    actor.isAdmin ? listCheckIns(id, ["PENDING"]) : [],
  ]);
  const latest = recent.slice(0, 10);
  const people = await getPeopleByIds([...latest, ...pending].map((c) => c.personId));
  const nameOf = (c: { personId: string }) => people.get(c.personId)?.fullName.trim() ?? "";
  const [approve, reject] = tList("T-592");
  const sections: MobileSection[] = [];
  if (q && registers)
    sections.push({
      id: "results",
      rows: results.length
        ? results.map((p) => ({
            id: p.id,
            title: p.fullName.trim(),
            action: {
              id: "field.register",
              label: tList("T-598")[1],
              values: { occasionId: id, personId: p.id },
            },
          }))
        : [{ id: "empty", title: t("T-600") }],
    });
  if (pending.length)
    sections.push({
      id: "pending",
      title: `${t("T-591")} · ${pending.length}`,
      rows: pending.flatMap((c) =>
        (["APPROVE", "REJECT"] as const).map((decision) => ({
          id: c.id + decision,
          title: nameOf(c),
          action: {
            id: "field.decide",
            label: decision === "APPROVE" ? approve : reject,
            values: { occasionId: id, checkInId: c.id, decision },
          },
        })),
      ),
    });
  sections.push({
    id: "recent",
    title: t("T-603"),
    rows: latest.length
      ? latest.map((c) => ({
          id: c.id,
          title: t("T-621", { nombre: nameOf(c), hora: formatTime(c.at) }),
        }))
      : [{ id: "none", title: t("T-671") }],
  });
  return {
    title: t("T-614", { título: occasion.title }),
    subtitle: t("T-615"),
    links: [
      { id: "field", href: base, title: tList("T-4909")[0] },
      {
        id: "console",
        href: `/admin/ocasiones/${id}`,
        title: t("T-584", { título: occasion.title }),
      },
    ],
    logistics: {
      kind: "host",
      occasionId: id,
      operatorId: actor.personId,
      canRegister: registers,
      q,
    },
    sections,
  };
}
async function requireFieldOccasion(actor: Actor, values: Record<string, string>) {
  const id = values.occasionId ?? "";
  if (!(await fieldOccasion(actor, id))) throw new DomainError(t("T-412"));
  return id;
}
export const fieldActions: Record<string, MobileCommand> = {
  "field.register": {
    path: base,
    async run(actor, v) {
      const id = await requireFieldOccasion(actor, v);
      const personId = v.personId ?? "";
      const person = (await getPeopleByIds([personId])).get(personId);
      if (!person) throw new DomainError(t("T-032"));
      await hostCheckInAs(await actorContext(actor), {
        occasionId: id,
        personId,
        personName: person.fullName.trim(),
        source: actor.isAdmin ? "ADMIN" : "HOST",
        attendanceExtent: "FULL",
        attendanceList: null,
      });
      revalidatePath(hostPath(id));
      return hostPath(id);
    },
  },
  "field.decide": {
    path: base,
    async run(actor, v) {
      const id = await requireFieldOccasion(actor, v);
      if (!actor.isAdmin || (v.decision !== "APPROVE" && v.decision !== "REJECT"))
        throw new DomainError(t("T-412"));
      await decideCheckInAs(await actorContext(actor), {
        occasionId: id,
        checkInId: v.checkInId ?? "",
        decision: v.decision,
        reason: null,
        seenStatus: "PENDING",
      });
      revalidatePath(hostPath(id));
      return hostPath(id);
    },
  },
  "field.excuse": {
    path: base,
    async run(actor, v) {
      if (!(await adminAreaRoles(actor)).isAdmin) throw new DomainError(t("T-412"));
      const row = await getRequest(v.requestId ?? "");
      if (!row || row.kind !== "EXCUSE" || row.status !== "PENDING" || isLate(row.payload))
        throw new DomainError(t("T-4357"));
      await decideRequestAs(await actorContext(actor), row.id, { decision: "APPROVED" });
      revalidatePath("/admin/solicitudes");
      return base;
    },
  },
};
