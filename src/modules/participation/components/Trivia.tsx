"use client";

import { useId, useState } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import type { SubmitDenial } from "../gamification-types";
import {
  type SubmissionProps,
  SubmissionStatus,
  useChallengeSubmission,
} from "./challenge-submission";

// Trivia de un reto en Mi OE (ADR-067): un solo envío y radios accesibles por pregunta.

const ERROR_COPY: Record<SubmitDenial, ClientCopyCode> = {
  DISABLED: "T-2442",
  NOT_FOUND: "T-2441",
  NOT_OPEN: "T-2438",
  NOT_ELIGIBLE: "T-2440",
  ALREADY: "T-2439",
  TERM_CLOSED: "T-2443",
  INVALID_INPUT: "T-2426",
  REQUEST_CONFLICT: "T-2444",
  INCOMPLETE: "T-2426",
};

interface TriviaQuestion {
  ordinal: number;
  prompt: string;
  options: string[];
}

type Props = SubmissionProps & { questions: TriviaQuestion[]; passPercent: number };

export function Trivia({ questions, passPercent, ...submission }: Props) {
  const groupId = useId();
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const { ready, pending, message, setMessage, reply, send } = useChallengeSubmission(
    submission,
    ERROR_COPY,
  );

  function submit() {
    if (!ready) return;
    const chosen = answers.filter((answer) => answer !== null);
    if (chosen.length < answers.length) return setMessage(t("T-2426"));
    send({ answers: chosen });
  }

  if (reply?.ok) {
    return (
      <output className="block font-semibold" aria-live="polite">
        {reply.status === "COMPLETED"
          ? t("T-2422", {
              aciertos: reply.score ?? 0,
              total: reply.total ?? questions.length,
              n: reply.points ?? 0,
            })
          : (reply.reason ?? "")}
      </output>
    );
  }

  return (
    <ActionForm
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      aria-busy={pending}
      className="flex flex-col gap-5"
    >
      <p className="text-sm text-tinta-suave">
        {t("T-2418", { n: questions.length, porcentaje: passPercent })}
      </p>
      {questions.map((question, qIndex) => (
        <fieldset key={question.ordinal} className="flex flex-col gap-2">
          <legend className="eyebrow text-xs">
            {t("T-2421", { n: qIndex + 1, total: questions.length })}
          </legend>
          <p className="font-semibold">{question.prompt}</p>
          <div className="flex flex-col gap-1" role="radiogroup">
            {question.options.map((option, oIndex) => (
              <label
                key={`${groupId}-${qIndex + 1}-${oIndex + 1}`}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-borde bg-fondo px-3 py-2 text-sm has-checked:border-oe-blue has-checked:bg-oe-blue-soft has-checked:text-oe-navy"
              >
                <input
                  type="radio"
                  name={`${groupId}-q-${qIndex + 1}`}
                  checked={answers[qIndex] === oIndex}
                  onChange={() =>
                    setAnswers(answers.map((answer, i) => (i === qIndex ? oIndex : answer)))
                  }
                />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <SubmissionStatus pending={pending} message={message} />
      <button
        type="submit"
        disabled={!ready}
        className="boton-primario self-start disabled:opacity-60"
      >
        {tList("T-2420")[1]}
      </button>
    </ActionForm>
  );
}
