import { z } from "zod";
import { ForbiddenError } from "@/modules/identity";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../_lib/access";
import { accountCommands } from "../_lib/account-commands";
import { adminRequestCommands } from "../_lib/admin-requests";
import { voteCommand } from "../_lib/assembly";
import { checkInCommand } from "../_lib/attendance";
import { applyCommand } from "../_lib/calls";
import { consentCommand } from "../_lib/community";
import { coordinationCommands } from "../_lib/coordination";
import { directoryCommands } from "../_lib/directory";
import { fieldCommands } from "../_lib/field";
import { judgeCommands } from "../_lib/field-judge";
import { deliveryCommands } from "../_lib/field-operations";
import { formCommands } from "../_lib/forms";
import { libraryCommands } from "../_lib/library";
import { availabilityCommands } from "../_lib/logistics-availability";
import { inventoryCommands } from "../_lib/logistics-inventory";
import { marketingCommands } from "../_lib/marketing";
import { memberCommands } from "../_lib/member";
import type { MobileCommand } from "../_lib/model";
import { consoleCommands } from "../_lib/occasion-actions";
import { placePredictionCommand } from "../_lib/predictions";
import { requestCommands } from "../_lib/requests";
import { rewardsCommands } from "../_lib/rewards";
import { wallCommands } from "../_lib/wall";

const commands: Record<string, MobileCommand> = {
  ...accountCommands,
  ...directoryCommands,
  ...rewardsCommands,
  ...availabilityCommands,
  ...inventoryCommands,
  ...fieldCommands,
  ...consoleCommands,
  ...adminRequestCommands,
  ...judgeCommands,
  ...deliveryCommands,
  ...coordinationCommands,
  ...marketingCommands,
  ...wallCommands,
  "assembly.vote": voteCommand,
  "prediction.place": placePredictionCommand,
  ...requestCommands,
  ...formCommands,
  "call.apply": applyCommand,
  ...libraryCommands,
  consent: consentCommand,
  checkIn: checkInCommand,
  ...memberCommands,
};
const input = z.object({
  id: z.string().max(128),
  values: z.record(z.string().max(128), z.string().max(16000)).default({}),
});
export async function POST(request: Request) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  const { id, values } = parsed.data;
  const command = Object.hasOwn(commands, id) ? commands[id] : undefined;
  if (!command) return mobileJson({ error: t("T-4357") }, 400);
  const actor = await mobileActor(command.path);
  if (actor instanceof Response) return actor;
  try {
    return mobileJson({ href: await command.run(actor, values) });
  } catch (error) {
    if (error instanceof ForbiddenError) return mobileJson({ error: t("T-412") }, 403);
    if (error instanceof DomainError) return mobileJson({ error: error.message }, 422);
    if (error instanceof z.ZodError) return mobileJson({ error: t("T-260") }, 422);
    throw error;
  }
}
