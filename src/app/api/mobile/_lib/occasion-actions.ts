import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { type Actor, hasRecentStepUp } from "@/modules/identity";
import {
  CHECK_IN_STATUSES,
  cancelOccasionAs,
  canOpenOccasion,
  closeOccasionAs,
  createPollAs,
  decideCheckInAs,
  decideManyAs,
  hostCheckInAs,
  listCheckIns,
  type OccasionListRow,
  openOccasionAs,
  pollOccasionId,
  rotateSecretAs,
  setPollStatusAs,
  setRotatingCodeAs,
} from "@/modules/participation";
import { getPeopleByIds } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { fieldOccasion } from "./field";
import type { MobileCommand } from "./model";
export const consolePath = (id: string) => `/admin/ocasiones/${id}`;
const invalid = () => new DomainError(t("T-4357"));
const denied = () => new DomainError(t("T-412"));

/** A dónde va ADMIN antes de cancelar una actividad con puntos ya entregados; null si puede seguir. */
export function cancelStepPath(actor: Actor, occasion: OccasionListRow): string | null {
  return occasion.points > 0 && occasion.approvedCount > 0 && !hasRecentStepUp(actor)
    ? `/app/ajustes/verificar?volver=ocasion-${occasion.id}`
    : null;
}

type Operation = (
  who: CommandActor,
  occasion: OccasionListRow,
  values: Record<string, string>,
  actor: Actor,
) => Promise<unknown>;

const setPollStatus =
  (status: "OPEN" | "CLOSED"): Operation =>
  async (who, { id }, v) => {
    if (!v.pollId || (await pollOccasionId(v.pollId)) !== id) throw invalid();
    await setPollStatusAs(who, v.pollId, status);
  };

const operations: Record<string, Operation> = {
  async open(who, occasion, _, actor) {
    if (!canOpenOccasion(actor, occasion)) throw denied();
    await openOccasionAs(who, occasion.id, { isAdmin: actor.isAdmin });
  },
  close: (who, { id }) => closeOccasionAs(who, id),
  cancel: (who, { id }, v) => cancelOccasionAs(who, id, v.reason ?? ""),
  enable: (who, { id }) => setRotatingCodeAs(who, id, true),
  disable: (who, { id }) => setRotatingCodeAs(who, id, false),
  rotate: (who, { id }) => rotateSecretAs(who, id),
  async decide(who, { id }, v, actor) {
    if (!actor.isAdmin) throw denied();
    const seen = z.enum(CHECK_IN_STATUSES).safeParse(v.seen),
      decision = z.enum(["APPROVE", "REJECT", "CANCEL"]).safeParse(v.decision);
    if (!seen.success || !decision.success) throw invalid();
    await decideCheckInAs(who, {
      occasionId: id,
      checkInId: v.checkInId ?? "",
      decision: decision.data,
      reason: v.reason?.trim() || null,
      seenStatus: seen.data,
    });
  },
  async approveAll(who, { id }, _, actor) {
    if (!actor.isAdmin) throw denied();
    const pending = await listCheckIns(id, ["PENDING"]);
    await decideManyAs(
      who,
      id,
      pending.map((r) => r.id),
      "APPROVE",
    );
  },
  async register(who, { id }, v, actor) {
    const personId = v.personId ?? "";
    const person = (await getPeopleByIds([personId])).get(personId);
    const choice = z.enum(["FULL", "FIRST", "SECOND"]).safeParse(v.attendanceChoice || "FULL");
    if (!person || !choice.success) throw invalid();
    await hostCheckInAs(who, {
      occasionId: id,
      personId,
      personName: person.fullName.trim(),
      source: actor.isAdmin ? "ADMIN" : "HOST",
      ...(choice.data === "FULL"
        ? { attendanceExtent: "FULL", attendanceList: null }
        : { attendanceExtent: "PARTIAL", attendanceList: choice.data }),
    });
  },
  pollCreate: (who, { id }, v) =>
    createPollAs(who, {
      occasionId: id,
      question: v.question ?? "",
      options: (v.options ?? "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
      secret: v.secret === "on",
    }),
  pollOpen: setPollStatus("OPEN"),
  pollClose: setPollStatus("CLOSED"),
};

async function execute(actor: Actor, v: Record<string, string>) {
  const id = v.occasionId ?? "",
    name = v.operation ?? "",
    path = consolePath(id);
  const occasion = await fieldOccasion(actor, id);
  if (!occasion) throw denied();
  if (name === "search") {
    const q = v.q?.trim().slice(0, 160);
    return q ? `${path}?q=${encodeURIComponent(q)}` : path;
  }
  if (name === "cancel") {
    if (!actor.isAdmin) throw denied();
    const step = cancelStepPath(actor, occasion);
    if (step) return step;
  }
  const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;
  if (!operation) throw invalid();
  await operation(await actorContext(actor), occasion, v, actor);
  revalidatePath(path);
  revalidatePath("/admin/campo");
  return path;
}
export const consoleActions: Record<string, MobileCommand> = {
  "occasion.operate": { path: "/admin/campo", run: execute },
};
