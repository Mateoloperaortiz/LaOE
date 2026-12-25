"use server";

import "server-only";
import { requireAdminContext } from "@/app/_lib/actor";
import { checkInTicketAs } from "@/modules/forms";
import { recordIdSchema } from "@/shared/lib/record-id";

// La puerta de una edición (ADR-187): quien opera lee la entrada propia de un inscrito con su sesión.

export async function scanTicketAction(
  eventId: string,
  editionId: string,
  scanned: string,
): Promise<{ ok: boolean; message: string }> {
  const event = recordIdSchema.parse(eventId);
  const edition = recordIdSchema.parse(editionId);
  const actor = await requireAdminContext(`/admin/eventos/${event}/ediciones/${edition}/entrada`);
  return checkInTicketAs(actor, edition, scanned);
}
