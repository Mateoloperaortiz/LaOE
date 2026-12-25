import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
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
const step = (id: string) => `/app/ajustes/verificar?volver=ocasion-${id}`;
async function execute(actor: Actor, v: Record<string, string>) {
  const id = v.occasionId ?? "",
    occasion = await fieldOccasion(actor, id);
  if (!occasion) throw denied();
  const who = await actorContext(actor),
    path = consolePath(id);
  switch (v.operation) {
    case "search":
      return v.q?.trim() ? `${path}?q=${encodeURIComponent(v.q.trim().slice(0, 160))}` : path;
    case "open":
      if (!canOpenOccasion(actor, occasion)) throw denied();
      await openOccasionAs(who, id, { isAdmin: actor.isAdmin });
      break;
    case "close":
      await closeOccasionAs(who, id);
      break;
    case "cancel":
      if (!actor.isAdmin) throw denied();
      if (occasion.points > 0 && occasion.approvedCount > 0 && !hasRecentStepUp(actor))
        return step(id);
      await cancelOccasionAs(who, id, v.reason ?? "");
      break;
    case "enable":
    case "disable":
      await setRotatingCodeAs(who, id, v.operation === "enable");
      break;
    case "rotate":
      await rotateSecretAs(who, id);
      break;
    case "decide": {
      if (!actor.isAdmin) throw denied();
      const seen = z.enum(CHECK_IN_STATUSES).safeParse(v.seen);
      if (
        !seen.success ||
        (v.decision !== "APPROVE" && v.decision !== "REJECT" && v.decision !== "CANCEL")
      )
        throw invalid();
      await decideCheckInAs(who, {
        occasionId: id,
        checkInId: v.checkInId ?? "",
        decision: v.decision,
        reason: v.reason?.trim() || null,
        seenStatus: seen.data,
      });
      break;
    }
    case "approveAll":
      if (!actor.isAdmin) throw denied();
      await decideManyAs(
        who,
        id,
        (await listCheckIns(id, ["PENDING"])).map((r) => r.id),
        "APPROVE",
      );
      break;
    case "register": {
      const personId = v.personId ?? "",
        p = (await getPeopleByIds([personId])).get(personId);
      if (!p) throw invalid();
      const choice = z.enum(["FULL", "FIRST", "SECOND"]).safeParse(v.attendanceChoice || "FULL");
      if (!choice.success) throw invalid();
      const full = choice.data === "FULL";
      await hostCheckInAs(who, {
        occasionId: id,
        personId,
        personName: p.fullName?.trim() ?? "",
        source: actor.isAdmin ? "ADMIN" : "HOST",
        attendanceExtent: full ? "FULL" : "PARTIAL",
        attendanceList: choice.data === "FULL" ? null : choice.data,
      });
      break;
    }
    case "pollCreate":
      await createPollAs(who, {
        occasionId: id,
        question: v.question ?? "",
        options: (v.options ?? "")
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
        secret: v.secret === "on",
      });
      break;
    case "pollOpen":
    case "pollClose":
      if (!v.pollId || (await pollOccasionId(v.pollId)) !== id) throw invalid();
      await setPollStatusAs(who, v.pollId, v.operation === "pollOpen" ? "OPEN" : "CLOSED");
      break;
    default:
      throw invalid();
  }
  revalidatePath(path);
  revalidatePath("/admin/campo");
  return path;
}
export const consoleActions: Record<string, MobileCommand> = {
  "occasion.operate": { path: "/admin/campo", run: execute },
};
