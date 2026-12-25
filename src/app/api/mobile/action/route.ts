import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { submitCheckIn } from "@/app/_lib/submit-check-in";
import { loadPublishedPolicy } from "@/app/_reads/privacy-policy";
import { markInboxRead, openInboxItem } from "@/modules/comms";
import { markOnboardingStepAs } from "@/modules/crm";
import { ForbiddenError } from "@/modules/identity";
import { ownContactSchema, recordConsentAs, updateOwnContactAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../_lib/access";
import { accountActions } from "../_lib/account-commands";
import { adminRequestActions } from "../_lib/admin-requests";
import { voteCommand } from "../_lib/assembly";
import { applyCommand } from "../_lib/calls";
import { commandAt, invalid } from "../_lib/commands";
import { coordinationActions } from "../_lib/coordination";
import { directoryActions } from "../_lib/directory";
import { fieldActions } from "../_lib/field";
import { judgeActions } from "../_lib/field-judge";
import { fieldOperationActions } from "../_lib/field-operations";
import { formCommands } from "../_lib/forms";
import { libraryActions } from "../_lib/library";
import { availabilityActions } from "../_lib/logistics-availability";
import { inventoryActions } from "../_lib/logistics-inventory";
import type { MobileCommand } from "../_lib/model";
import { consoleActions } from "../_lib/occasion-actions";
import { placePredictionCommand } from "../_lib/predictions";
import { requestCommands } from "../_lib/requests";
import { rewardsActions } from "../_lib/rewards";
import { wallCommands } from "../_lib/wall";

const commands: Record<string, MobileCommand> = {
  ...accountActions,
  ...directoryActions,
  ...rewardsActions,
  ...availabilityActions,
  ...inventoryActions,
  ...fieldActions,
  ...consoleActions,
  ...adminRequestActions,
  ...judgeActions,
  ...fieldOperationActions,
  ...coordinationActions,
  ...wallCommands,
  "assembly.vote": voteCommand,
  "prediction.place": placePredictionCommand,
  ...requestCommands,
  ...formCommands,
  "call.apply": applyCommand,
  ...libraryActions,
  consent: {
    path: "/autorizacion",
    async run(actor, values) {
      const { version, page } = await loadPublishedPolicy();
      if (!page || !version || values.version !== version) throw new DomainError(t("T-2088"));
      await recordConsentAs(await actorContext(actor), actor.personId, "MEMBERSHIP", "SELF");
      return actor.access === "ALUMNI" ? "/app/egresados" : "/app";
    },
  },
  checkIn: {
    path: "/app/asistencia",
    async run(actor, values) {
      const path = await submitCheckIn(actor, {
        publicId: values.publicId ?? "",
        code: values.code,
        boosterId: values.boosterId,
      });
      if (!path) throw invalid();
      return path;
    },
  },
  contact: commandAt("/app/ajustes", async (who, values) => {
    const contact = ownContactSchema.safeParse(values);
    if (!contact.success) throw new DomainError(t("T-1632"));
    await updateOwnContactAs(who, contact.data);
  }),
  "inbox.read": {
    path: "/app/avisos",
    async run(actor) {
      await markInboxRead(actor.personId);
      return "/app/avisos";
    },
  },
  "inbox.open": {
    path: "/app/avisos",
    async run(actor, values) {
      if (!values.id) throw invalid();
      return (await openInboxItem(actor.personId, values.id))?.href ?? "/app/avisos";
    },
  },
  onboarding: commandAt("/app", async (who, values) => {
    if (!values.termId || !values.stepKey || values.stepKey.length > 40) throw invalid();
    await markOnboardingStepAs(who, values.termId, values.stepKey);
  }),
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
