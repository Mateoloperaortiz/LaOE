import { actorContext, type CommandActor } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { MobileCommand } from "./model";

export const invalid = () => new DomainError(t("T-4357"));
export const denied = () => new DomainError(t("T-412"));

/** Un comando que ejecuta lo suyo y vuelve siempre a la misma pantalla. */
export function commandAt(
  path: string,
  run: (who: CommandActor, values: Record<string, string>, actor: Actor) => Promise<unknown>,
): MobileCommand {
  return {
    path,
    async run(actor, values) {
      await run(await actorContext(actor), values, actor);
      return path;
    },
  };
}
