import type { Actor } from "@/modules/identity";
import { getSurveyInviteForActor } from "@/modules/participation";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { FormularioEncuesta } from "./FormularioEncuesta";

/** La encuesta de una ocasión, abierta por el token del push o por el id de la invitación (ADR-174). */
export async function SurveyScreen({
  actor,
  target,
}: {
  actor: Actor;
  target: { token: string } | { invite: string };
}) {
  // Quien está en licencia no responde encuestas.
  const invite =
    actor.membershipStatus === "ON_LEAVE"
      ? null
      : await getSurveyInviteForActor(
          actor.personId,
          "token" in target ? target.token : { inviteId: target.invite },
        );
  if (!invite) {
    return (
      <div className="flex flex-col gap-6">
        <h1>{t("T-1161")}</h1>
        <p>{t("T-2041")}</p>
      </div>
    );
  }
  const title =
    invite.state === "NOT_FOUND" ? t("T-1161") : t("T-1095", { actividad: invite.occasionTitle });
  const closed = { ANSWERED: t("T-1099"), EXPIRED: t("T-1100"), NOT_FOUND: t("T-1101") };
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-display-lg">{title}</h1>
      {invite.state === "OPEN" ? (
        <>
          <p className="max-w-prose">{t("T-1096")}</p>
          <FormularioEncuesta {...target} fields={invite.fields} closed={closed} />
        </>
      ) : (
        <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {closed[invite.state]}
        </p>
      )}
      <Link href="/app" className="boton-secundario self-start">
        {t("T-1094")}
      </Link>
    </div>
  );
}
