import { SURVEY_TEXT_MIN, type surveySummary } from "@/modules/participation";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";

type Survey = NonNullable<Awaited<ReturnType<typeof surveySummary>>>;
type Question = Survey["questions"][number];

/** Lo que se muestra de una respuesta contada: una calificación nombra sus dos extremos. */
function answerLabel(type: Question["type"], value: string): string {
  if (type === "RATING") {
    const [low, high] = tList("T-1102");
    const edges: Record<string, string> = { "1": low, "5": high };
    return `${edges[value] ?? ""} ${value}`;
  }
  if (type === "CHECKBOX") return tList("T-1058")[value === "true" ? 0 : 1];
  return value;
}

function Distribution({ question }: { question: Question }) {
  return (
    <ul className="flex list-none flex-wrap gap-2 p-0 text-sm">
      {question.distribution.map((item) => (
        <li key={item.value}>
          <Insignia background="sky">
            {answerLabel(question.type, item.value)}: {item.count}
          </Insignia>
        </li>
      ))}
    </ul>
  );
}

function Answers({ question }: { question: Question }) {
  if (question.type === "RATING") {
    return (
      <>
        <p className="text-display-md">
          {question.average === null ? "—" : t("T-1164", { promedio: question.average.toFixed(1) })}
        </p>
        <Distribution question={question} />
      </>
    );
  }
  if (question.distribution.length > 0) return <Distribution question={question} />;
  if (question.texts) {
    return (
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {question.texts.map((text, index) => (
          <li key={`${question.key}-${index.toString()}`}>{text}</li>
        ))}
      </ul>
    );
  }
  return <p className="text-sm text-tinta-suave">{t("T-1165", { n: SURVEY_TEXT_MIN })}</p>;
}

/** Los resultados de la encuesta de una ocasión cerrada; sin encuesta, lo dice. */
export function SurveyResults({ survey }: { survey: Survey | null }) {
  return (
    <section
      aria-labelledby="encuesta-titulo"
      className="rounded-xl border border-borde bg-fondo p-4"
    >
      <details>
        <summary id="encuesta-titulo" className="cursor-pointer py-1 font-semibold">
          {t("T-1161")}
        </summary>
        <div className="mt-4">
          {!survey ? (
            <p className="text-tinta-suave">{t("T-1166")}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="font-semibold">
                {survey.formTitle} ·{" "}
                {t("T-1162", { respondieron: survey.answered, invitados: survey.invited })}
              </p>
              {survey.answered === 0 ? (
                <p className="text-tinta-suave">{t("T-1163")}</p>
              ) : (
                <ul className="flex list-none flex-col gap-4 p-0">
                  {survey.questions.map((question) => (
                    <li
                      key={question.key}
                      className="flex flex-col gap-2 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
                    >
                      <h3 className="font-semibold">{question.label}</h3>
                      <Answers question={question} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
