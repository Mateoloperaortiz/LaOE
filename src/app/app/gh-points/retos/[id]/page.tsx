import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireActor } from "@/modules/identity";
import {
  getChallengeForMember,
  listBoostersFor,
  loadGamificationSettings,
} from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { Cartel, Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Vacio } from "../../../_ui/Vacio";
import { BoosterSelector } from "./_ui/BoosterSelector";
import { ChallengeAction } from "./_ui/ChallengeAction";

// Detalle de un reto en Mi OE (ADR-067): la consigna en Markdown, la actividad vinculada de los
// presenciales y el bloque de acción según formato y estado de la entrega. correctIndex solo se
// muestra cuando el reto ya cerró.

export const metadata: Metadata = { title: t("T-2406") };

const KIND_INDEX = { PRESENTIAL: 0, TRIVIA: 1, EVIDENCE: 2 } as const;

export default async function RetoDetallePage({
  params,
  searchParams,
}: PageProps<"/app/gh-points/retos/[id]">) {
  const actor = await requireActor("/app/gh-points/retos");
  const settings = await loadGamificationSettings();
  if (!settings.enabled) {
    redirect("/app/gh-points");
  }
  const { id } = await params;
  const search = await searchParams;
  const boosterError = typeof search.error === "string" ? search.error : "";
  const boosterSaved = typeof search.guardado === "string" ? search.guardado : "";
  const term = await getCurrentTerm();
  if (!term) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-display-lg">{t("T-2406")}</h1>
        <Vacio texto={t("T-548")} />
      </div>
    );
  }
  const challenge = await getChallengeForMember(id, actor.personId);
  if (!challenge) {
    notFound();
  }
  const kindLabel = tList("T-2409")[KIND_INDEX[challenge.kind]];
  const points = challenge.rewardPoints ?? challenge.basePoints;
  // Selector de booster: reto abierto con premio y sin participación.
  const canBoost =
    (challenge.state === "OPEN" || challenge.state === "SCHEDULED") &&
    challenge.basePoints > 0 &&
    !challenge.participation;
  const boosters = canBoost ? await listBoostersFor(actor.personId) : [];
  const available = boosters.filter((item) => item.state === "AVAILABLE");

  return (
    <div className="flex flex-col gap-8">
      <Cartel
        variante="azul"
        nivel="h1"
        eyebrow={kindLabel}
        titulo={challenge.title}
        subtitulo={`${t("T-2412", { fecha: formatDateTime(challenge.closesAt) })} · ${t("T-2413", { n: points })}`}
        elemento={null}
      >
        <div className="mt-6 flex flex-wrap gap-2">
          {challenge.occasion ? (
            <span className="eyebrow text-xs">
              {t("T-2450", { actividad: challenge.occasion.title })}
            </span>
          ) : null}
          <Insignia fondo="paper">{t("T-2577")}</Insignia>
        </div>
      </Cartel>

      {challenge.description ? <Markdown source={challenge.description} /> : null}

      {canBoost && available.length > 0 ? (
        <BoosterSelector
          challengeId={challenge.id}
          available={available}
          saved={boosterSaved !== ""}
          error={boosterError}
        />
      ) : null}

      <ChallengeAction challenge={challenge} />

      <p>
        <Link href="/app/gh-points/retos" className="boton-secundario inline-block">
          {tList("T-2420")[6]}
        </Link>
      </p>
    </div>
  );
}
