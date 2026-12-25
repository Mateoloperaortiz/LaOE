import type { MemberChallengeDetail } from "@/modules/participation";
import { RewardBreakdown } from "@/modules/participation/components/RewardBreakdown";
import { MomentoExito } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { CircleCheckIcon } from "@/shared/ui/icons/CircleCheckIcon";
import { CircleDotIcon } from "@/shared/ui/icons/CircleDotIcon";

function Option({
  option,
  chosen,
  correct,
}: {
  option: string;
  chosen: boolean;
  correct: boolean;
}) {
  const [chosenLabel, correctLabel] = tList("T-2673");
  let look = "border-borde text-tinta-suave";
  if (chosen) look = "border-borde bg-fondo font-semibold";
  if (correct) look = "border-oe-blue bg-oe-blue-soft font-semibold text-oe-navy";
  return (
    <li className={`flex items-center gap-2 rounded-lg border px-3 py-1 text-sm ${look}`}>
      {chosen ? <CircleDotIcon label={chosenLabel} /> : null}
      <span className="min-w-0 flex-1">{option}</span>
      {correct ? <CircleCheckIcon label={correctLabel} /> : null}
    </li>
  );
}

/** Las respuestas del miembro; la correcta solo se marca cuando el reto ya cerró. */
export function TriviaResult({
  challenge,
  participation,
}: {
  challenge: MemberChallengeDetail;
  participation: NonNullable<MemberChallengeDetail["participation"]>;
}) {
  const answers = participation.answers ?? [];
  const reveal = challenge.state === "CLOSED" || challenge.state === "CANCELLED";
  const hasKey = challenge.questions.some((question) => question.correctIndex !== null);
  const completed = participation.status === "COMPLETED";
  return (
    <section className="flex flex-col gap-4" aria-labelledby="trivia-resultado">
      <h2 id="trivia-resultado" className="text-display-md">
        {t("T-2573")}
      </h2>
      {completed ? <MomentoExito clave={`reto:${challenge.id}`} /> : null}
      {participation.score !== null && participation.total !== null ? (
        <p className="font-semibold">
          {completed
            ? t("T-2422", {
                aciertos: participation.score,
                total: participation.total,
                n: challenge.rewardPoints ?? challenge.basePoints,
              })
            : `${participation.score} / ${participation.total}`}
        </p>
      ) : null}
      <ol className="flex list-none flex-col gap-4 p-0">
        {challenge.questions.map((question, qIndex) => (
          <li key={question.ordinal} className="flex flex-col gap-1">
            <p className="font-semibold">
              {t("T-2421", { n: qIndex + 1, total: challenge.questions.length })} ·{" "}
              {question.prompt}
            </p>
            <ul className="flex list-none flex-col gap-1 p-0">
              {question.options.map((option, oIndex) => (
                <Option
                  key={`${question.ordinal}-${oIndex + 1}`}
                  option={option}
                  chosen={answers[qIndex] === oIndex}
                  correct={reveal && question.correctIndex === oIndex}
                />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {reveal && hasKey ? (
        <p className="eyebrow text-xs">{t("T-2424")}</p>
      ) : (
        <p className="text-sm text-tinta-suave">{t("T-2425")}</p>
      )}
      {completed && participation.reward ? (
        <RewardBreakdown reward={participation.reward} boosterKind={challenge.boosterKind} />
      ) : null}
      {participation.status === "REJECTED" ? (
        <p className="text-sm text-tinta-suave">{participation.reason ?? ""}</p>
      ) : null}
    </section>
  );
}
