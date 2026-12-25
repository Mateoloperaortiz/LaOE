"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import { APP_TIME_ZONE, atHourIn } from "@/shared/lib/dates-pure";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import {
  isPanalPangram,
  normalizePanalWord,
  PANAL_REWARD,
  panalCheckpoints,
  panalRank,
  panalWordError,
  panalWordScore,
  reachedPanalCheckpoints,
} from "../panal-engine";
import type {
  PanalDenial,
  PanalGameView,
  PanalPuzzleView,
  PanalResult,
  SubmitPanalInput,
  TodayPanal,
} from "../panal-types";
import { dayLabel, prizeLabel } from "./game-copy";
import styles from "./Panal.module.css";
import { useGameRequest, useNewDay } from "./use-game";

const ERROR_COPY: Record<PanalDenial, ClientCopyCode> = {
  INVALID_INPUT: "T-2756",
  NOT_FOUND: "T-2755",
  NOT_ELIGIBLE: "T-1250",
  NO_TERM: "T-1249",
  TERM_CLOSED: "T-1249",
  DICTIONARY_UNAVAILABLE: "T-2755",
  EXPIRED: "T-2753",
  TOO_SHORT: "T-2746",
  MISSING_CENTER: "T-2747",
  OUTSIDE_LETTERS: "T-2748",
  UNKNOWN_WORD: "T-2749",
};
const MAX_DRAFT = 32;
// Con estas negativas el tablero queda quieto hasta pedir el estado actual.
const BLOCKING: ReadonlySet<PanalDenial> = new Set([
  "NO_TERM",
  "TERM_CLOSED",
  "NOT_ELIGIBLE",
  "EXPIRED",
  "DICTIONARY_UNAVAILABLE",
  "NOT_FOUND",
]);

function wordMessage(word: string, added: boolean): string {
  if (!added) return t("T-2745");
  return t(isPanalPangram(word) ? "T-2744" : "T-2743", {
    palabra: word,
    n: panalWordScore(word),
  });
}

function shuffled(letters: string[]): string[] {
  const next = [...letters];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j] ?? "", next[i] ?? ""];
  }
  if (next.join("") === letters.join("")) next.push(next.shift() ?? "");
  return next;
}

/** Un refresh desde otra pestaña puede traer más palabras, jamás retroceder el progreso. */
function latestGame(ours: PanalGameView | null, house: PanalGameView | null) {
  const ahead =
    house && (!ours || house.words.length > ours.words.length || house.points > ours.points);
  return ahead ? house : ours;
}

type DayBarProps = { day: string; puzzle: PanalPuzzleView | null; score: number };

function DayBar({ day, puzzle, score }: DayBarProps) {
  const rank = puzzle ? (tList("T-2739")[panalRank(score, puzzle.maxScore)] ?? "") : "";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borde pb-4">
      <time dateTime={day} className="text-sm text-tinta-suave">
        {dayLabel(atHourIn(APP_TIME_ZONE, day, 12))}
      </time>
      <span className="font-semibold">{t("T-2762", { rango: rank })}</span>
    </div>
  );
}

type BoardProps = { puzzle: PanalPuzzleView; game: PanalGameView | null };

function Progress({ puzzle, game }: BoardProps) {
  const score = game?.score ?? 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <strong className="tabular-nums">{t("T-2732", { n: score })}</strong>
        <span>{t("T-2733", { n: game?.words.length ?? 0, total: puzzle.totalWords })}</span>
      </div>
      <progress
        className={styles.progress}
        value={score}
        max={puzzle.maxScore}
        aria-label={t("T-2732", { n: score })}
      />
      <p className="text-sm text-tinta-suave">
        {game?.complete
          ? t("T-2742")
          : game?.points === PANAL_REWARD
            ? t("T-2741")
            : t("T-2740", { n: Math.max(0, puzzle.geniusScore - score) })}
      </p>
    </div>
  );
}

type HiveProps = {
  /** La central va de primera. */
  letters: string[];
  disabled: boolean;
  onLetter: (letter: string) => void;
};

function Hive({ letters, disabled, onLetter }: HiveProps) {
  return (
    <fieldset className={styles.hive} aria-label={t("T-2731")} disabled={disabled}>
      {letters.map((letter, index) => (
        <button
          key={index === 0 ? "center" : `outer-${index}`}
          type="button"
          className={`${styles.cell} ${index === 0 ? styles.center : ""}`}
          aria-label={index === 0 ? t("T-2730", { letra: letter }) : letter}
          onClick={() => onLetter(letter)}
        >
          {letter}
        </button>
      ))}
    </fieldset>
  );
}

type ControlsProps = {
  editable: boolean;
  canSubmit: boolean;
  submitLabel: string;
  onErase: () => void;
  onShuffle: () => void;
};

function Controls({ editable, canSubmit, submitLabel, onErase, onShuffle }: ControlsProps) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className="boton-secundario" disabled={!editable} onClick={onErase}>
        {t("T-2728")}
      </button>
      <button type="button" className="boton-secundario" disabled={!editable} onClick={onShuffle}>
        {t("T-2729")}
      </button>
      <button type="submit" className="boton-primario" disabled={!canSubmit}>
        {submitLabel}
      </button>
    </div>
  );
}

type NoticesProps = {
  availability: TodayPanal["availability"];
  newDay: boolean;
  canRefresh: boolean;
  pending: boolean;
};

function Notices({ availability, newDay, canRefresh, pending }: NoticesProps) {
  const router = useRouter();
  return (
    <>
      {availability !== "AVAILABLE" ? (
        <p className="text-sm">{t(ERROR_COPY[availability])}</p>
      ) : null}
      {newDay ? <p className="text-sm">{t("T-2753")}</p> : null}
      {canRefresh ? (
        <button
          type="button"
          className="self-center text-sm font-semibold underline underline-offset-4"
          disabled={pending}
          onClick={() => router.refresh()}
        >
          {t("T-2754")}
        </button>
      ) : null}
    </>
  );
}

type RewardsProps = BoardProps & {
  /** Los tres tramos de premio; sin ellos se paga una sola vez al llegar a genio. */
  checkpointsEnabled: boolean;
  canClaim: boolean;
  pending: boolean;
  onClaim: () => void;
};

function Rewards({ puzzle, game, checkpointsEnabled, canClaim, pending, onClaim }: RewardsProps) {
  const points = game?.points ?? 0;
  const awarded = game?.awardedCheckpoints ?? [];
  const owed =
    checkpointsEnabled &&
    game !== null &&
    reachedPanalCheckpoints(game.words.length, game.score, puzzle.geniusScore).some(
      (checkpoint) => !awarded.includes(checkpoint.id),
    );
  return (
    <div>
      <h2 className="mb-3 text-titulo-md">{t("T-3000")}</h2>
      <p className="text-sm font-semibold tabular-nums">{t("T-3001", { n: points })}</p>
      <p className="mt-2 text-sm">
        {points === PANAL_REWARD
          ? t("T-3485")
          : checkpointsEnabled
            ? t(points ? "T-3434" : "T-3433")
            : t("T-2738", { premio: prizeLabel(PANAL_REWARD) })}
      </p>
      {checkpointsEnabled ? (
        <ul className="mt-3 list-none space-y-2 p-0 text-sm">
          {panalCheckpoints(puzzle.geniusScore).map((checkpoint) => (
            <li key={checkpoint.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <span>
                {checkpoint.words ? t("T-3002", { n: checkpoint.words }) : t("T-3003")}
                {awarded.includes(checkpoint.id) ? ` · ${t("T-3005")}` : ""}
              </span>
              <span className="tabular-nums">{t("T-3004", { n: checkpoint.points })}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm text-tinta-suave">{t("T-3008")}</p>
      {owed && canClaim ? (
        <div className="mt-3 flex flex-col items-start gap-2">
          <p className="text-sm">{t("T-3013")}</p>
          <button type="button" className="boton-secundario" disabled={pending} onClick={onClaim}>
            {t("T-3012")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function FoundWords({ words }: { words: string[] }) {
  return (
    <div>
      <h2 className="mb-3 text-titulo-md">{t("T-2734")}</h2>
      {words.length ? (
        <ul className={styles.words}>
          {words
            .toSorted((a, b) => a.localeCompare(b, "es"))
            .map((word) => (
              <li key={word} className={isPanalPangram(word) ? styles.pangram : ""}>
                <span aria-hidden={isPanalPangram(word) ? true : undefined}>{word}</span>
                {isPanalPangram(word) ? (
                  <span className="sr-only">{t("T-2758", { palabra: word })}</span>
                ) : null}
                <span aria-hidden="true">+{panalWordScore(word)}</span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="text-sm text-tinta-suave">{t("T-2735")}</p>
      )}
    </div>
  );
}

function Rules({ checkpointsEnabled }: { checkpointsEnabled: boolean }) {
  return (
    <details open className="border-t border-borde pt-4">
      <summary className="cursor-pointer font-semibold">{t("T-2736")}</summary>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-tinta-suave">
        {tList("T-2737").map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <p className="mt-4 text-sm font-semibold">
        {checkpointsEnabled ? t("T-3011") : t("T-2738", { premio: prizeLabel(PANAL_REWARD) })}
      </p>
    </details>
  );
}

type Props = {
  initial: TodayPanal;
  onStart: (day: string) => Promise<PanalResult>;
  onWord: (input: SubmitPanalInput) => Promise<PanalResult>;
};

/** La partida del día y lo que se puede hacer con ella. */
function usePanalGame({ initial, onStart, onWord }: Props) {
  const { busy, message, setMessage, retry, setRetry, pending, ask } =
    useGameRequest<SubmitPanalInput>("T-2751");
  const newDay = useNewDay(initial.nextAvailableAt, busy, { byClock: true });
  const [game, setGame] = useState(initial.game);
  const [draft, setDraft] = useState("");
  const [blocked, setBlocked] = useState(false);
  const { puzzle } = initial;
  const current = latestGame(game, initial.game);
  const words = current?.words ?? [];
  const canPlay = initial.availability === "AVAILABLE" && !blocked && !newDay;
  const active = canPlay && current !== null && !current.complete;

  function act(request?: SubmitPanalInput) {
    ask(async () => {
      const result = request ? await onWord(request) : await onStart(initial.day);
      setRetry(null);
      if (result.game) setGame(result.game);
      if (!result.ok) {
        setMessage(t(ERROR_COPY[result.reason]));
        if (BLOCKING.has(result.reason)) setBlocked(true);
        return;
      }
      setDraft("");
      const news = request ? [wordMessage(request.word, result.added)] : [];
      const award = current ? result.game.points - current.points : 0;
      if (award > 0) news.push(t("T-3009", { premio: prizeLabel(award) }));
      setMessage(news.join(" "));
    }, request);
  }

  function submit() {
    if (retry) return act(retry);
    if (!active || !current || !puzzle || busy.current) return;
    const word = normalizePanalWord(draft);
    const error = panalWordError(word, puzzle.letters, puzzle.center);
    if (error) return setMessage(t(ERROR_COPY[error]));
    if (words.includes(word)) return setMessage(t("T-2745"));
    act({ gameId: current.id, word });
  }

  return {
    busy,
    message,
    retry,
    pending,
    newDay,
    blocked,
    current,
    words,
    canPlay,
    active,
    draft,
    setDraft,
    act,
    submit,
  };
}

export function Panal(props: Props) {
  const { initial } = props;
  const { puzzle, checkpointsEnabled } = initial;
  const inputId = useId();
  const play = usePanalGame(props);
  const { message, retry, pending, newDay, current, canPlay, active, setDraft } = play;
  const [outer, setOuter] = useState(() =>
    [...(puzzle?.letters ?? "")].filter((letter) => letter !== puzzle?.center),
  );
  const editable = active && !pending && !retry;

  return (
    <section id="panal" data-capa="juego" aria-label={t("T-2722")} className={styles.game}>
      <DayBar day={initial.day} puzzle={puzzle} score={current?.score ?? 0} />
      {puzzle ? (
        <>
          <Progress puzzle={puzzle} game={current} />
          <div className={styles.columns}>
            <div className="flex min-w-0 flex-col gap-4">
              <ActionForm
                onSubmit={(event) => {
                  event.preventDefault();
                  play.submit();
                }}
                className="flex flex-col gap-2 sm:gap-4"
              >
                <label htmlFor={inputId} className="sr-only">
                  {t("T-2726")}
                </label>
                <output
                  className="min-h-6 text-center text-sm font-semibold"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {pending ? t("T-2750") : message || t("T-2726")}
                </output>
                <input
                  id={inputId}
                  value={play.draft}
                  disabled={!editable}
                  onChange={(event) =>
                    setDraft(normalizePanalWord(event.target.value).slice(0, MAX_DRAFT))
                  }
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={64}
                  className={styles.input}
                />
                <Hive
                  letters={[puzzle.center, ...outer]}
                  disabled={!editable}
                  onLetter={(letter) => setDraft((value) => (value + letter).slice(0, MAX_DRAFT))}
                />
                <p className="text-center text-sm font-semibold">
                  {t("T-2760", { letra: puzzle.center })}
                </p>
                {current ? (
                  <Controls
                    editable={editable}
                    canSubmit={!pending && (active || retry !== null)}
                    submitLabel={t(retry ? "T-2757" : "T-2727")}
                    onErase={() => setDraft((value) => value.slice(0, -1))}
                    onShuffle={() => setOuter(shuffled(outer))}
                  />
                ) : canPlay ? (
                  <button
                    type="button"
                    className="boton-primario self-center"
                    disabled={pending}
                    onClick={() => play.act()}
                  >
                    {t("T-2725")}
                  </button>
                ) : null}
              </ActionForm>
              {checkpointsEnabled ? (
                <Link
                  href="/app/juegos"
                  className="self-center text-sm font-semibold underline underline-offset-4"
                  aria-disabled={pending}
                  onClick={(event) => {
                    if (play.busy.current) event.preventDefault();
                  }}
                >
                  {t("T-3007")}
                </Link>
              ) : null}
              <Notices
                availability={initial.availability}
                newDay={newDay}
                canRefresh={newDay || play.blocked || message !== ""}
                pending={pending}
              />
            </div>
            <aside className="flex min-w-0 flex-col gap-6">
              <Rewards
                puzzle={puzzle}
                game={current}
                checkpointsEnabled={checkpointsEnabled}
                canClaim={canPlay}
                pending={pending}
                onClaim={() => play.act()}
              />
              <FoundWords words={play.words} />
              <Rules checkpointsEnabled={checkpointsEnabled} />
            </aside>
          </div>
        </>
      ) : (
        <p>{t("T-2755")}</p>
      )}
    </section>
  );
}
