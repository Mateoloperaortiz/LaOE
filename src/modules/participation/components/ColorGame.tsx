"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import { COLOR_POINT_THRESHOLDS } from "../color-engine";
import type {
  ColorDenial,
  ColorResult,
  ColorRunView,
  NextColorRoundInput,
  StartColorInput,
  SubmitColorRoundInput,
  TodayColor,
} from "../color-types";
import styles from "./ColorGame.module.css";
import { Final, Mixer, PrimaryButton, Ready, RoundResult, RoundsBar, Watch } from "./ColorPhases";
import { useGameRequest } from "./use-game";

const ERROR_COPY: Record<ColorDenial, ClientCopyCode> = {
  INVALID_INPUT: "T-3543",
  NOT_FOUND: "T-3543",
  NOT_ELIGIBLE: "T-3541",
  NO_TERM: "T-3542",
  TERM_CLOSED: "T-3542",
  EXPIRED: "T-3525",
  FINISHED: "T-3545",
  REQUEST_CONFLICT: "T-3545",
  ROUND_NOT_READY: "T-3545",
  TOO_EARLY: "T-3544",
};

type Request =
  | { kind: "START"; input: StartColorInput }
  | { kind: "NEXT"; input: NextColorRoundInput }
  | { kind: "SUBMIT"; input: SubmitColorRoundInput };

type Phase = "READY" | "WATCH" | "MATCH" | "RESULT" | "FINISHED";
const PHASE_COPY: Partial<Record<Phase, ClientCopyCode>> = {
  WATCH: "T-3502",
  MATCH: "T-3530",
  RESULT: "T-3531",
};

const roundKeyOf = (run: ColorRunView) => `${run.id}:${run.round}`;

/** `watched` es la ronda cuyo color ya se terminó de mirar. */
function phaseOf(run: ColorRunView | null, watched: string | null): Phase {
  if (!run || run.status === "EXPIRED") return "READY";
  if (run.status === "FINISHED") return "FINISHED";
  if (run.results.at(-1)?.round === run.round) return "RESULT";
  return run.target && watched !== roundKeyOf(run) ? "WATCH" : "MATCH";
}

function Rules() {
  const [averageHeading, pointsHeading] = tList("T-3533");
  return (
    <details className={styles.rules}>
      <summary>{t("T-3534")}</summary>
      <ul>
        {tList("T-3535").map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <table>
        <caption className="sr-only">{t("T-3534")}</caption>
        <thead>
          <tr>
            <th scope="col">{averageHeading}</th>
            <th scope="col" className="text-right">
              {pointsHeading}
            </th>
          </tr>
        </thead>
        <tbody>
          {COLOR_POINT_THRESHOLDS.map(({ minAverage, points }) => (
            <tr key={minAverage}>
              <th scope="row">{t("T-3539", { minimo: minAverage })}</th>
              <td>{points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`${styles.notice} mt-4`}>{t("T-3538")}</p>
    </details>
  );
}

type UnavailableProps = {
  availability: TodayColor["availability"];
  /** La casa negó el último pedido: hay que traer el estado guardado para seguir. */
  blocked: boolean;
  pending: boolean;
  onRefresh: () => void;
};

function Unavailable({ availability, blocked, pending, onRefresh }: UnavailableProps) {
  return (
    <>
      {blocked ? (
        <button
          type="button"
          className="boton-secundario self-start"
          disabled={pending}
          onClick={onRefresh}
        >
          {t("T-3537")}
        </button>
      ) : null}
      {availability !== "AVAILABLE" ? (
        <p className={styles.notice}>{t(ERROR_COPY[availability])}</p>
      ) : null}
    </>
  );
}

type Props = {
  initial: TodayColor;
  onStart: (input: StartColorInput) => Promise<ColorResult>;
  onNextRound: (input: NextColorRoundInput) => Promise<ColorResult>;
  onSubmit: (input: SubmitColorRoundInput) => Promise<ColorResult>;
};

/** La partida del día y los pedidos a la casa. */
function useColorGame({ initial, onStart, onNextRound, onSubmit }: Props) {
  const router = useRouter();
  const { message, setMessage, retry, setRetry, sending, pending, ask } =
    useGameRequest<Request>("T-3519");
  const heading = useRef<HTMLHeadingElement>(null);
  const previousPhase = useRef<string | null>(null);
  const requestedRefresh = useRef(false);
  const [run, setRun] = useState(initial.open ?? initial.credited);
  const [blocked, setBlocked] = useState(false);
  const [creditedToday, setCreditedToday] = useState(Boolean(initial.credited));
  const [watched, setWatched] = useState<string | null>(null);
  const phase = phaseOf(run, watched);

  // Un refresh explícito adopta el estado guardado, también después de jugar en otra pestaña.
  useEffect(() => {
    if (!requestedRefresh.current) return;
    requestedRefresh.current = false;
    setRun(initial.open ?? initial.credited);
    setCreditedToday(Boolean(initial.credited));
    setBlocked(false);
    setRetry(null);
    setMessage("");
  }, [initial, setMessage, setRetry]);

  useEffect(() => {
    if (previousPhase.current && previousPhase.current !== phase) heading.current?.focus();
    previousPhase.current = phase;
  }, [phase]);

  function request({ kind, input }: Request) {
    if (kind === "START") return onStart(input);
    return kind === "NEXT" ? onNextRound(input) : onSubmit(input);
  }

  function act(action: Request) {
    ask(async () => {
      const result = await request(action);
      setRetry(null);
      if (!result.ok) {
        setMessage(t(ERROR_COPY[result.reason]));
        if (result.reason !== "TOO_EARLY") setBlocked(true);
        return;
      }
      const next = result.run;
      setRun(next);
      if (next.points > 0) setCreditedToday(true);
      if (next.watchUntil && !next.target && next.results.length < next.round) {
        setMessage(t("T-3547"));
      }
    }, action);
  }

  function refresh() {
    requestedRefresh.current = true;
    router.refresh();
  }

  return {
    heading,
    run,
    phase,
    setWatched,
    creditedToday,
    blocked,
    message,
    retry,
    sending,
    pending,
    /** Hoy se puede jugar y la casa no negó el último pedido. */
    available: initial.availability === "AVAILABLE" && !blocked,
    act,
    refresh,
  };
}

/** La pantalla de la fase en la que va la partida. */
function Stage({ game }: { game: ReturnType<typeof useColorGame> }) {
  const { heading, run, phase, setWatched, retry, sending, pending, available, act } = game;
  const waiting = pending || retry !== null;
  const start = available ? (
    <div className={styles.actions}>
      <PrimaryButton
        disabled={waiting}
        onClick={() => act({ kind: "START", input: { requestId: crypto.randomUUID() } })}
      >
        {t(sending?.kind === "START" ? "T-3521" : phase === "FINISHED" ? "T-3517" : "T-3498")}
      </PrimaryButton>
    </div>
  ) : null;

  if (!run || phase === "READY") return <Ready heading={heading}>{start}</Ready>;
  if (phase === "WATCH" && run.target) {
    return (
      <Watch
        key={roundKeyOf(run)}
        heading={heading}
        target={run.target}
        roundKey={roundKeyOf(run)}
        onWatched={setWatched}
      />
    );
  }
  if (phase === "MATCH") {
    return (
      <Mixer
        key={roundKeyOf(run)}
        heading={heading}
        disabled={waiting || !available}
        sending={sending?.kind === "SUBMIT"}
        onSubmit={(answer) =>
          act({
            kind: "SUBMIT",
            input: { runId: run.id, round: run.round, answer, requestId: crypto.randomUUID() },
          })
        }
      />
    );
  }
  const last = run.results.at(-1);
  if (phase === "RESULT" && last) {
    return (
      <RoundResult heading={heading} result={last}>
        <PrimaryButton
          disabled={waiting || !available}
          onClick={() =>
            act({ kind: "NEXT", input: { runId: run.id, requestId: crypto.randomUUID() } })
          }
        >
          {t(sending?.kind === "NEXT" ? "T-3532" : "T-3513")}
        </PrimaryButton>
      </RoundResult>
    );
  }
  if (run.average === null) return null;
  return (
    <Final heading={heading} run={run} average={run.average}>
      {start}
    </Final>
  );
}

/** La casa decide secuencia, precisión y premio. La UI sólo observa y envía mezclas HSL. */
export function ColorGame(props: Props) {
  const game = useColorGame(props);
  const { message, retry, pending } = game;
  const status = PHASE_COPY[game.phase];
  return (
    <section id="color" data-capa="juego" aria-label={t("T-3487")} className={styles.game}>
      <RoundsBar run={game.run} />

      <p className={styles.notice}>{t(game.creditedToday ? "T-3524" : "T-3522")}</p>

      <Stage game={game} />

      <output aria-live="polite" className={styles.message}>
        {message || (status ? t(status) : "")}
      </output>
      {retry ? (
        <button
          type="button"
          className="boton-secundario self-start"
          disabled={pending}
          onClick={() => game.act(retry)}
        >
          {t("T-2663")}
        </button>
      ) : null}
      <Unavailable
        availability={props.initial.availability}
        blocked={game.blocked}
        pending={pending}
        onRefresh={game.refresh}
      />

      <Rules />
    </section>
  );
}
