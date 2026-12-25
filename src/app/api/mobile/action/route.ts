import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { submitCheckIn } from "@/app/a/[publicId]/submit";
import { markInboxRead, openInboxItem } from "@/modules/comms";
import { findPublicPage } from "@/modules/content";
import { markOnboardingStepAs } from "@/modules/crm";
import { ForbiddenError } from "@/modules/identity";
import { ownContactSchema, recordConsentAs, updateOwnContactAs } from "@/modules/people";
import { getPrivacyPolicyState } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../_lib/access";
import { voteCommand } from "../_lib/assembly";
import { applyCommand } from "../_lib/calls";
import { coordinationActions } from "../_lib/coordination";
import { directoryActions } from "../_lib/directory";
import { fieldOperationActions } from "../_lib/field-operations";
import { formCommands } from "../_lib/forms";
import { libraryActions } from "../_lib/library";
import { logisticsActions } from "../_lib/logistics";
import type { MobileCommand } from "../_lib/model";
import { placePredictionCommand } from "../_lib/predictions";
import { requestCommands } from "../_lib/requests";
import { rewardsActions } from "../_lib/rewards";
import { accountActions } from "../_lib/settings";
import { wallCommands } from "../_lib/wall";

const commands: Record<string, MobileCommand> = {
  ...accountActions,
  ...directoryActions,
  ...rewardsActions,
  ...logisticsActions,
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
      const [policy, page] = await Promise.all([
        getPrivacyPolicyState(),
        findPublicPage("privacidad"),
      ]);
      if (
        !policy.ready ||
        !policy.version ||
        page?.status !== "PUBLISHED" ||
        !page.body.trim() ||
        values.version !== policy.version
      )
        throw new DomainError(t("T-2088"));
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
      if (!path) throw new DomainError(t("T-4357"));
      return path;
    },
  },
  contact: {
    path: "/app/ajustes",
    async run(actor, values) {
      const contact = ownContactSchema.safeParse(values);
      if (!contact.success) throw new DomainError(t("T-1632"));
      await updateOwnContactAs(await actorContext(actor), contact.data);
      return "/app/ajustes";
    },
  },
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
      if (!values.id) throw new DomainError(t("T-4357"));
      return (await openInboxItem(actor.personId, values.id))?.href ?? "/app/avisos";
    },
  },
  onboarding: {
    path: "/app",
    async run(actor, values) {
      if (!values.termId || !values.stepKey || values.stepKey.length > 40)
        throw new DomainError(t("T-4357"));
      await markOnboardingStepAs(await actorContext(actor), values.termId, values.stepKey);
      return "/app";
    },
  },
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
