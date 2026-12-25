import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadChallengeBoosters } from "@/app/_reads/points";
import { requireActor } from "@/modules/identity";
import { challengePrize, getChallengeForMember } from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { Cartel, Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { NoTerm } from "../../../_ui/NoTerm";
import { requireGamification } from "../../_ui/require-gamification";
import { BoosterSelector } from "./_ui/BoosterSelector";
import { ChallengeAction } from "./_ui/ChallengeAction";

export const metadata: Metadata = { title: t("T-2406") };

const KIND_INDEX = { PRESENTIAL: 0, TRIVIA: 1, EVIDENCE: 2 } as const;

export default async function ChallengeDetailPage({
  params,
  searchParams,
}: PageProps<"/app/gh-points/retos/[id]">) {
  const actor = await requireActor("/app/gh-points/retos");
  await requireGamification();
  const { id } = await params;
  const search = await searchParams;
  const boosterError = typeof search.error === "string" ? search.error : "";
  const boosterSaved = typeof search.guardado === "string" && search.guardado !== "";
  const term = await getCurrentTerm();
  if (!term) {
    return <NoTerm title={t("T-2406")} />;
  }
  const challenge = await getChallengeForMember(id, actor.personId);
  if (!challenge) {
    notFound();
  }
  const kindLabel = tList("T-2409")[KIND_INDEX[challenge.kind]];
  const { available, targeted } = await loadChallengeBoosters(actor.personId, challenge);

  return (
    <div className="flex flex-col gap-8">
      <Cartel
        variant="azul"
        level="h1"
        eyebrow={kindLabel}
        title={challenge.title}
        subtitle={`${t("T-2412", { fecha: formatDateTime(challenge.closesAt) })} · ${t("T-2413", { n: challengePrize(challenge) })}`}
        element={null}
      >
        <div className="mt-6 flex flex-wrap gap-2">
          {challenge.occasion ? (
            <span className="eyebrow text-xs">
              {t("T-2450", { actividad: challenge.occasion.title })}
            </span>
          ) : null}
          <Insignia background="paper">{t("T-2577")}</Insignia>
        </div>
      </Cartel>

      {challenge.description ? <Markdown source={challenge.description} /> : null}

      {available.length > 0 ? (
        <BoosterSelector
          challengeId={challenge.id}
          available={available}
          targeted={targeted}
          saved={boosterSaved}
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
