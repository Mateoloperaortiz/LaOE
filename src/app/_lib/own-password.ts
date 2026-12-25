import { type Actor, passwordProblemText, setOwnPassword } from "@/modules/identity";
import { getPersonRecord } from "@/modules/people";
import { t } from "@/shared/copy";
import { clientIp } from "@/shared/lib/request";

/** Guarda la contraseña propia; devuelve el texto del rechazo, o `null` si quedó. */
export async function changeOwnPassword(
  actor: Actor,
  input: { current: string; password: string },
): Promise<string | null> {
  const person = await getPersonRecord(actor.personId);
  const result = await setOwnPassword({
    ...input,
    personId: actor.personId,
    email: actor.email,
    names: [person?.firstName ?? "", person?.lastName ?? ""],
    keepSessionId: actor.sessionId,
    ip: await clientIp(),
  });
  if (result.ok) return null;
  if (result.reason === "LOCKED") return t("T-2097");
  return result.reason === "CURRENT" ? t("T-2115") : passwordProblemText(result.problem);
}
