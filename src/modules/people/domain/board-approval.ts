import { z } from "zod";
import { boardApprovalStatus } from "@/db/enums";
import type { CommandContext } from "@/db/tx";
import { notificationRequested } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { SeatAuthority } from "../schema";
import { APPOINTMENT_KINDS } from "./appointment-kinds";
import { type BoardSeat, currentSeatAuthority, currentSeatDeciders } from "./board-seats";

/** Lo que un cargo decide sobre un aval. */
export const BOARD_DECISIONS = ["APPROVED", "REJECTED"] as const;

const approvalDecision = z.object({
  decision: z.enum(BOARD_DECISIONS),
  note: z.string().trim().max(500).default(""),
});
export type BoardDecision = z.input<typeof approvalDecision>;

export function readBoardDecision(raw: BoardDecision) {
  const input = approvalDecision.parse(raw);
  if (input.decision === "REJECTED" && input.note.length < 2)
    throw new DomainError(t("T-5087"), "note");
  return input;
}

const BOARD_APPROVAL_STATUSES = boardApprovalStatus.enumValues;
export function boardApprovalLabel(status: (typeof BOARD_APPROVAL_STATUSES)[number]) {
  return tLabels("T-5157", BOARD_APPROVAL_STATUSES)[status];
}

/** El nombre del cargo; si `decidedAs` dice que la Presidencia suplió a la VP, el de la Presidencia. */
export function boardSeatLabel(seat: BoardSeat, decidedAs?: SeatAuthority | null) {
  return tLabels("T-444", APPOINTMENT_KINDS)[decidedAs === "PRESIDENCY" ? "PRESIDENT" : seat];
}

/** Si quien actúa ocupa hoy la Presidencia. */
export async function isPresidency(ctx: CommandContext): Promise<boolean> {
  return (
    ctx.actor.personId !== null &&
    (await currentSeatAuthority(ctx.actor.personId, "PRESIDENT", ctx.tx)) === "HOLDER"
  );
}

export async function requireApprovalAuthority(ctx: CommandContext, seat: BoardSeat, now: Date) {
  const authority =
    ctx.actor.personId && (await currentSeatAuthority(ctx.actor.personId, seat, ctx.tx, now));
  if (!authority) throw new DomainError(t("T-5088", { cargo: boardSeatLabel(seat) }));
  return authority;
}

interface ApprovalNotice {
  title: string;
  body: string;
  url: string;
  tag?: string;
  dedupeKey: string;
}

export async function notifyApproval(
  ctx: CommandContext,
  personIds: readonly string[],
  notice: ApprovalNotice,
) {
  if (personIds.length === 0) return;
  await ctx.emit(
    eventOf(notificationRequested, {
      kind: "TRANSACTIONAL",
      recipients: personIds.map((personId) => ({ personId })),
      ...notice,
    }),
  );
}

/** Avisa a quien decide hoy por el cargo; si no hay nadie, el aval espera sin aviso. */
export async function notifySeat(
  ctx: CommandContext,
  seat: BoardSeat,
  now: Date,
  notice: ApprovalNotice,
) {
  await notifyApproval(ctx, await currentSeatDeciders(seat, now, ctx.tx), notice);
}
