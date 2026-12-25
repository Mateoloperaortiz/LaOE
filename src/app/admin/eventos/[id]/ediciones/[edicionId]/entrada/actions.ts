"use server";

import "server-only";
import { requireAdminContext } from "@/app/_lib/actor";
import { checkInTicketAs } from "@/modules/forms";
import { recordIdSchema } from "@/shared/lib/record-id";

export async function scanTicketAction(
  eventId: string,
  editionId: string,
  scanned: string,
): Promise<{ ok: boolean; message: string }> {
  const validEventId = recordIdSchema.parse(eventId);
  const validEditionId = recordIdSchema.parse(editionId);
  const actor = await requireAdminContext(
    `/admin/eventos/${validEventId}/ediciones/${validEditionId}/entrada`,
  );
  return checkInTicketAs(actor, validEditionId, scanned);
}
