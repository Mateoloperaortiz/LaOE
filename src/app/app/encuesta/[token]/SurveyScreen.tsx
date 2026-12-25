import type { getSurveyInviteForActor } from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { FormularioEncuesta } from "./FormularioEncuesta";

type Invite = Awaited<ReturnType<typeof getSurveyInviteForActor>>;

/** La encuesta de una ocasión, abierta por el token del push o por el id de la invitación (ADR-174). */
export function SurveyScreen({
  invite,
  target,
}: {
  /** `null` para quien está en licencia, que no responde encuestas. */
  invite: Invite | null;
  target: { token: string } | { invite: string };
}) {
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
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-display-lg">{title}</h1>
      {invite.state === "OPEN" ? (
        <>
          <p className="max-w-prose">{t("T-1096")}</p>
          <FormularioEncuesta
            {...target}
            fields={invite.fields}
            labels={{
              submit: t("T-1097"),
              required: t("T-853"),
              multiHelp: t("T-870"),
              dateHelp: t("T-871"),
              rating: tList("T-1102"),
              thanks: t("T-1098"),
              answered: t("T-1099"),
              expired: t("T-1100"),
              notFound: t("T-1101"),
            }}
          />
        </>
      ) : (
        <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {invite.state === "ANSWERED"
            ? t("T-1099")
            : invite.state === "EXPIRED"
              ? t("T-1100")
              : t("T-1101")}
        </p>
      )}
      <Link href="/app" className="boton-secundario self-start">
        {t("T-1094")}
      </Link>
    </div>
  );
}
