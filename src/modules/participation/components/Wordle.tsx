"use client";

import { useRouter } from "next/navigation";
import { type Dispatch, type SetStateAction, useEffect, useId, useRef, useState } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import { APP_TIME_ZONE, atHourIn } from "@/shared/lib/dates-pure";
import { ActionForm } from "@/shared/ui/ActionForm";
import { ArrowsHorizontalIcon } from "@/shared/ui/icons/ArrowsHorizontalIcon";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { WORDLE_MAX_ATTEMPTS, wordleReward } from "../wordle-rules";
import type {
  SubmitWordleInput,
  TodayWordle,
  WordleDenial,
  WordleGameView,
  WordleLetterState,
  WordleResult,
} from "../wordle-types";
import { RewardTable } from "./GameParts";
import { dayLabel, prizeLabel } from "./game-copy";
import { useGameRequest, useNewDay } from "./use-game";

const KEYS = ["QWERTYUIOP", "ASDFGHJKLÑ", "ZXCVBNM"];
const ROWS = Array.from({ length: WORDLE_MAX_ATTEMPTS }, (_, index) => index);
const COLUMNS = [0, 1, 2, 3, 4];
const STATES = ["correct", "present", "absent"] as const;
const COLORS: Record<WordleLetterState, string> = {
  correct: "border-oe-blue bg-oe-blue text-oe-navy",
  present: "border-oe-yellow bg-oe-yellow text-oe-navy",
  absent: "border-oe-navy bg-oe-navy text-oe-paper",
};
// La marca acompaña al color para que el estado no dependa solo de él; va con trazo grueso porque
// mide 10 a 14 px. El estado que se anuncia es el texto `sr-only` de cada celda.
const MARKS: Record<WordleLetterState, typeof CheckIcon> = {
  correct: CheckIcon,
  present: ArrowsHorizontalIcon,
  absent: XIcon,
};
const [correct, present, absent] = tList("T-1240");
const LABELS: Record<WordleLetterState, string> = { correct, present, absent };
const WEIGHT = { absent: 1, present: 2, correct: 3 } as const;
const UNMARKED = "border-borde bg-fondo text-tinta";
// Con estas negativas ya no se puede seguir jugando hoy.
const BLOCKING: ReadonlySet<WordleDenial> = new Set([
  "NO_TERM",
  "TERM_CLOSED",
  "NOT_ELIGIBLE",
  "EXPIRED",
]);
const ERROR_COPY: Record<WordleDenial, ClientCopyCode> = {
  INVALID_INPUT: "T-1243",
  NOT_FOUND: "T-1255",
  NOT_ELIGIBLE: "T-1250",
  NO_TERM: "T-1249",
  TERM_CLOSED: "T-1249",
  EXPIRED: "T-1252",
  FINISHED: "T-1267",
  STALE_ATTEMPT: "T-1253",
  UNKNOWN_WORD: "T-1244",
  DICTIONARY_UNAVAILABLE: "T-1251",
  EXHAUSTED: "T-1251",
  REQUEST_CONFLICT: "T-1255",
};

function keyboardWord(value: string): string {
  return value
    .normalize("NFC")
    .toUpperCase()
    .replace(
      /[ÁÉÍÓÚÜ]/g,
      (letter) => ({ Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ü: "U" })[letter] ?? letter,
    )
    .replace(/[^A-ZÑ]/g, "")
    .slice(0, 5);
}

type Attempts = WordleGameView["attempts"];

/** El mejor estado que ya se sabe de cada letra, para pintar el teclado. */
function knownLetters(attempts: Attempts): Map<string, WordleLetterState> {
  const known = new Map<string, WordleLetterState>();
  for (const attempt of attempts) {
    Array.from(attempt.guess).forEach((letter, index) => {
      const state = attempt.feedback[index];
      const before = known.get(letter);
      if (state && (!before || WEIGHT[state] > WEIGHT[before])) known.set(letter, state);
    });
  }
  return known;
}

function statusText(initial: TodayWordle, game: WordleGameView | null, active: boolean): string {
  switch (game?.status) {
    case "WON":
      return t("T-1245", { n: game.attempts.length, premio: prizeLabel(game.points) });
    case "LOST":
      return t("T-1246");
    case "EXPIRED":
      return initial.availability === "AVAILABLE" ? t("T-1252") : "";
    case "IN_PROGRESS":
      return active
        ? t("T-1264", { premio: prizeLabel(wordleReward(game.attempts.length + 1)) })
        : "";
    default:
      return "";
  }
}

function LetterCell({ letter, state }: { letter: string; state: WordleLetterState | undefined }) {
  const Mark = state ? MARKS[state] : null;
  return (
    <span
      className={`relative flex aspect-square items-center justify-center rounded-lg border-2 text-2xl font-bold sm:text-3xl ${state ? COLORS[state] : UNMARKED}`}
    >
      <span aria-hidden="true">{letter}</span>
      {Mark ? <Mark size={12} stroke={3} className="absolute right-1 bottom-1" /> : null}
      <span className="sr-only">
        {letter
          ? t("T-1242", { letra: letter, estado: state ? LABELS[state] : t("T-1236") })
          : t("T-1263")}
      </span>
    </span>
  );
}

function Board({ attempts, draft }: { attempts: Attempts; draft: string }) {
  return (
    <ol aria-label={t("T-1262")} className="mx-auto grid w-full max-w-xs list-none gap-1.5 p-0">
      {ROWS.map((row) => {
        const attempt = attempts[row];
        const letters = attempt?.guess ?? (row === attempts.length ? draft : "");
        return (
          <li
            key={row}
            aria-label={t("T-1241", { n: row + 1 })}
            className="grid grid-cols-5 gap-1.5"
          >
            {COLUMNS.map((column) => (
              <LetterCell
                key={column}
                letter={letters[column] ?? ""}
                state={attempt?.feedback[column]}
              />
            ))}
          </li>
        );
      })}
    </ol>
  );
}

type KeyboardProps = {
  attempts: Attempts;
  disabled: boolean;
  onLetter: (letter: string) => void;
};

function Keyboard({ attempts, disabled, onLetter }: KeyboardProps) {
  const known = knownLetters(attempts);
  return (
    <fieldset aria-label={t("T-1259")} className="flex flex-col gap-1">
      {KEYS.map((keys) => (
        <div key={keys} className="flex justify-center gap-1">
          {Array.from(keys).map((letter) => {
            const state = known.get(letter);
            const Mark = state ? MARKS[state] : null;
            return (
              <button
                key={letter}
                type="button"
                disabled={disabled}
                aria-label={state ? t("T-1242", { letra: letter, estado: LABELS[state] }) : letter}
                onClick={() => onLetter(letter)}
                className={`relative flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md border text-sm font-bold disabled:opacity-60 ${state ? COLORS[state] : UNMARKED}`}
              >
                <span>{letter}</span>
                {Mark ? (
                  <Mark size={10} stroke={3} className="absolute right-0.5 bottom-0.5" />
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </fieldset>
  );
}

type GuessFormProps = {
  attempts: Attempts;
  draft: string;
  onDraft: Dispatch<SetStateAction<string>>;
  pending: boolean;
  retrying: boolean;
  onSubmit: () => void;
};

function GuessForm({ attempts, draft, onDraft, pending, retrying, onSubmit }: GuessFormProps) {
  const editable = !pending && !retrying;
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editable) input.current?.focus({ preventScroll: true });
  }, [editable]);

  return (
    <ActionForm
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor={inputId} className="text-sm font-semibold">
        {t("T-1236")}
      </label>
      <input
        ref={input}
        id={inputId}
        value={draft}
        onChange={(event) => onDraft(keyboardWord(event.target.value))}
        disabled={!editable}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={10}
        className="min-h-12 w-full rounded-lg border-2 border-borde bg-fondo px-3 font-bold tracking-widest text-tinta"
      />
      <Keyboard
        attempts={attempts}
        disabled={!editable}
        onLetter={(letter) => onDraft((value) => keyboardWord(value + letter))}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="boton-primario flex-1 disabled:opacity-60"
        >
          {retrying ? t("T-1268") : t("T-1237")}
        </button>
        <button
          type="button"
          disabled={!editable}
          className="boton-secundario disabled:opacity-60"
          onClick={() => onDraft((value) => value.slice(0, -1))}
        >
          {t("T-1238")}
        </button>
      </div>
    </ActionForm>
  );
}

/** Convenciones, reglas y premios. */
function Guide({ nextAvailableAt }: { nextAvailableAt: string | null }) {
  return (
    <aside
      aria-label={t("T-1260")}
      className="flex flex-col gap-5 border-borde lg:border-l lg:pl-8"
    >
      <div className="flex flex-wrap gap-3 text-xs font-semibold">
        {STATES.map((state) => {
          const Mark = MARKS[state];
          return (
            <span key={state} className="flex items-center gap-1.5">
              <span
                className={`flex size-6 items-center justify-center rounded border ${COLORS[state]}`}
              >
                <Mark size={14} stroke={2.5} />
              </span>
              {LABELS[state]}
            </span>
          );
        })}
      </div>
      <details>
        <summary className="cursor-pointer font-semibold">{t("T-1260")}</summary>
        <p className="mt-2 text-sm leading-relaxed text-tinta-suave">{t("T-1233")}</p>
      </details>
      <div>
        <h3 className="mb-3 text-titulo-sm">{t("T-1234")}</h3>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-3430")}</p>
        <RewardTable
          caption={t("T-1234")}
          headings={tList("T-1235")}
          rows={ROWS.map((row) => [row + 1, wordleReward(row + 1)])}
          className="mt-3 w-full text-sm"
        />
      </div>
      {nextAvailableAt ? (
        <p className="text-sm text-tinta-suave">
          {t("T-1248", { fecha: dayLabel(new Date(nextAvailableAt)) })}
        </p>
      ) : null}
    </aside>
  );
}

type Props = {
  initial: TodayWordle;
  onStart: () => Promise<WordleResult>;
  onGuess: (input: SubmitWordleInput) => Promise<WordleResult>;
};

/** La partida del día y lo que se puede hacer con ella. */
function useWordleGame({ initial, onStart, onGuess }: Props) {
  const { busy, message, setMessage, retry, setRetry, pending, ask } =
    useGameRequest<SubmitWordleInput>("T-1254");
  const newDay = useNewDay(initial.nextAvailableAt, busy);
  const [game, setGame] = useState(initial.game);
  const [draft, setDraft] = useState("");
  const [blocked, setBlocked] = useState(false);
  const canPlay = initial.availability === "AVAILABLE" && !newDay && !blocked;
  const active = canPlay && game?.status === "IN_PROGRESS";

  function act(request?: SubmitWordleInput) {
    ask(async () => {
      const result = request ? await onGuess(request) : await onStart();
      setRetry(null);
      if (result.game) setGame(result.game);
      if (result.ok || result.reason === "STALE_ATTEMPT") setDraft("");
      if (!result.ok) {
        setMessage(t(ERROR_COPY[result.reason]));
        if (BLOCKING.has(result.reason)) setBlocked(true);
      }
    }, request);
  }

  function submit() {
    if (retry) return act(retry);
    if (!active || !game || busy.current) return;
    if (!/^[A-ZÑ]{5}$/.test(draft)) return setMessage(t("T-1243"));
    act({
      gameId: game.id,
      guess: draft,
      requestId: crypto.randomUUID(),
      expectedAttempt: game.attempts.length + 1,
    });
  }

  return {
    message,
    retry,
    pending,
    newDay,
    blocked,
    game,
    canPlay,
    active,
    draft,
    setDraft,
    act,
    submit,
  };
}

export function Wordle(props: Props) {
  const { initial } = props;
  const router = useRouter();
  const play = useWordleGame(props);
  const { message, retry, pending, newDay, game, active, act } = play;
  const attempts = game?.attempts ?? [];
  const available = initial.availability === "AVAILABLE";

  return (
    <section
      id="wordle"
      data-capa="juego"
      aria-labelledby="wordle-title"
      className="rounded-[var(--radius-cartel)] border-2 border-borde bg-fondo-alterno p-4 sm:p-6"
    >
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h2 id="wordle-title" className="text-display-md">
            {t("T-1230")}
          </h2>
          <p className="max-w-prose text-sm text-tinta-suave">{t("T-1231")}</p>
        </div>
        <time
          dateTime={initial.day}
          className="eyebrow rounded-full bg-oe-yellow px-3 py-2 text-oe-navy"
        >
          {dayLabel(atHourIn(APP_TIME_ZONE, initial.day, 12))}
        </time>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.65fr)] lg:gap-10">
        <div className="mx-auto flex w-full max-w-md flex-col gap-4">
          <Board attempts={attempts} draft={active ? play.draft : ""} />

          <output className="min-h-6 text-sm font-semibold" aria-live="polite" aria-atomic="true">
            {pending ? t("T-1239") : message || statusText(initial, game, active)}
          </output>
          {game?.answer ? (
            <p className="text-lg font-bold">{t("T-1247", { palabra: game.answer })}</p>
          ) : null}

          {active ? (
            <GuessForm
              attempts={attempts}
              draft={play.draft}
              onDraft={play.setDraft}
              pending={pending}
              retrying={retry !== null}
              onSubmit={play.submit}
            />
          ) : null}
          {!game && play.canPlay ? (
            <button
              type="button"
              className="boton-primario self-center disabled:opacity-60"
              disabled={pending}
              onClick={() => act()}
            >
              {t("T-1232")}
            </button>
          ) : null}
          {initial.availability !== "AVAILABLE" ? (
            <p className="text-sm">{t(ERROR_COPY[initial.availability])}</p>
          ) : null}
          {newDay ? <p className="text-sm font-semibold">{t("T-1266")}</p> : null}
          {!active && retry ? (
            <button
              type="button"
              className="boton-primario"
              disabled={pending}
              onClick={() => act(retry)}
            >
              {t("T-1268")}
            </button>
          ) : null}
          {game || newDay || message ? (
            <button
              type="button"
              className="self-start text-sm font-semibold underline underline-offset-4"
              disabled={pending}
              onClick={() => router.refresh()}
            >
              {t("T-1256")}
            </button>
          ) : null}
        </div>
        <Guide nextAvailableAt={available && !play.blocked ? initial.nextAvailableAt : null} />
      </div>
    </section>
  );
}
