"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { type ClientCopyCode, t, tLabels, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { looksSolved, SUDOKU_DIFFICULTIES, SUDOKU_REWARDS, sudokuReward } from "../sudoku-engine";
import { newSudokuPlay, restoreSudokuPlay, sudokuEmptyCells } from "../sudoku-play";
import type {
  AbandonSudokuInput,
  FinishSudokuInput,
  StartSudokuInput,
  SudokuDenial,
  SudokuDifficulty,
  SudokuPlay,
  SudokuResult,
  SudokuRunView,
  SudokuStartedView,
  SudokuStartResult,
  TodaySudoku,
} from "../sudoku-types";
import { GameHeader, GameQuestion, GameRules } from "./GameParts";
import { prizeLabel } from "./game-copy";
import { SudokuBoard } from "./SudokuBoard";
import { clearStoredRun, readStoredRun, writeStoredRun } from "./stored-run";
import { useGameRequest, useLiveRun } from "./use-game";

// Sudoku de la biblioteca de juegos (ADR-078). El navegador solo conoce las dadas —y la solución si
// la partida es con ayudas—: sabe cuándo enviar porque una cuadrícula completa, sin repetidos y con
// las dadas en su lugar es la solución. El premio lo decide el servidor al comparar.

const STORAGE = "oe-sudoku";
const DIFFICULTY_LABELS = tLabels("T-2681", SUDOKU_DIFFICULTIES);
const [plainMode, assistedMode] = tList("T-2683");
const [plainNote, assistedNote] = tList("T-2684");
const MODES = [
  { assisted: false, name: plainMode, note: plainNote },
  { assisted: true, name: assistedMode, note: assistedNote },
];

const ERROR_COPY: Record<SudokuDenial, ClientCopyCode> = {
  INVALID_INPUT: "T-2717",
  NOT_FOUND: "T-2717",
  NOT_ELIGIBLE: "T-2716",
  NO_TERM: "T-2715",
  TERM_CLOSED: "T-2715",
  EXPIRED: "T-2713",
  FINISHED: "T-2714",
  OPEN_RUN: "T-2719",
  NOT_SOLVED: "T-2718",
  REQUEST_CONFLICT: "T-2717",
};

const difficultyName = (value: SudokuDifficulty) => DIFFICULTY_LABELS[value] ?? value;
const modeName = (assisted: boolean) => (assisted ? assistedMode : plainMode);

type Live = { run: SudokuStartedView; play: SudokuPlay };

/** La partida con lo que guardó este navegador, o desde las dadas si no hay nada que sirva. */
function openRun(run: SudokuStartedView): Live {
  const saved = restoreSudokuPlay(readStoredRun(STORAGE, run.id)?.play, run.givens);
  return { run, play: saved ?? newSudokuPlay(run.givens) };
}

type Choice = Omit<StartSudokuInput, "requestId">;

type SetupProps = {
  choice: Choice;
  onChoice: (choice: Choice) => void;
  creditedToday: boolean;
  submitLabel: string;
  pending: boolean;
  onSubmit: () => void;
};

function Setup({ choice, onChoice, creditedToday, submitLabel, pending, onSubmit }: SetupProps) {
  return (
    <ActionForm
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <fieldset className="flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">{t("T-2680")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {SUDOKU_DIFFICULTIES.map((value) => (
            <label
              key={value}
              className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-titulo px-2 text-sm font-semibold text-titulo has-checked:bg-oe-yellow has-checked:text-oe-navy has-focus-visible:outline-3 has-focus-visible:outline-oe-orange"
            >
              <input
                type="radio"
                name="sudoku-difficulty"
                value={value}
                checked={choice.difficulty === value}
                onChange={() => onChoice({ ...choice, difficulty: value })}
                className="sr-only"
              />
              {difficultyName(value)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">{t("T-2682")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODES.map(({ assisted, name, note }) => (
            <label
              key={name}
              className="flex cursor-pointer flex-col gap-1 rounded-xl border-2 border-titulo p-3 text-sm text-titulo has-checked:bg-oe-yellow has-checked:text-oe-navy has-focus-visible:outline-3 has-focus-visible:outline-oe-orange"
            >
              <input
                type="radio"
                name="sudoku-mode"
                value={String(assisted)}
                checked={choice.assisted === assisted}
                onChange={() => onChoice({ ...choice, assisted })}
                className="sr-only"
              />
              <span className="font-semibold">{name}</span>
              <span>{note}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {creditedToday ? (
        <p className="text-sm">{t("T-2710")}</p>
      ) : (
        <div className="flex flex-col gap-1 rounded-xl border-2 border-oe-orange bg-fondo p-3 text-sm">
          <p className="font-semibold">{t("T-2685")}</p>
          <p>
            {t("T-2686", {
              premio: prizeLabel(sudokuReward(choice.difficulty, choice.assisted)),
            })}
          </p>
        </div>
      )}
      <div>
        <button type="submit" disabled={pending} className="boton-primario">
          {submitLabel}
        </button>
      </div>
    </ActionForm>
  );
}

function Summary({ live: { run, play } }: { live: Live }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm font-semibold">
      <p>
        {difficultyName(run.difficulty)} · {modeName(run.assisted)}
      </p>
      <p className="text-tinta-suave">{t("T-2702", { n: sudokuEmptyCells(play.values) })}</p>
    </div>
  );
}

type AbandonProps = {
  confirming: boolean;
  onConfirming: (confirming: boolean) => void;
  pending: boolean;
  onAbandon: () => void;
};

function Abandon({ confirming, onConfirming, pending, onAbandon }: AbandonProps) {
  const [confirmLabel, keepPlayingLabel] = tList("T-2695");
  if (confirming) {
    return (
      <GameQuestion
        text={t("T-2694")}
        primary={{ label: confirmLabel, onClick: onAbandon, disabled: pending }}
        secondary={{ label: keepPlayingLabel, onClick: () => onConfirming(false) }}
      />
    );
  }
  return (
    <button type="button" onClick={() => onConfirming(true)} className="boton-secundario">
      {t("T-2693")}
    </button>
  );
}

function Prize({ points }: { points: number }) {
  return (
    <p className="text-sm font-semibold">
      {points > 0 ? t("T-2708", { premio: prizeLabel(points) }) : t("T-2709")}
    </p>
  );
}

function Solved({ solved }: { solved: TodaySudoku["solved"] }) {
  if (SUDOKU_DIFFICULTIES.every((value) => solved[value] === 0)) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-semibold">{t("T-2720")}</p>
      <dl className="flex flex-wrap gap-x-4 gap-y-1">
        {SUDOKU_DIFFICULTIES.map((value) => (
          <div key={value} className="flex gap-1">
            <dt className="text-tinta-suave">{difficultyName(value)}</dt>
            <dd className="font-semibold">{solved[value]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type Props = {
  initial: TodaySudoku;
  onStart: (input: StartSudokuInput) => Promise<SudokuStartResult>;
  onFinish: (input: FinishSudokuInput) => Promise<SudokuResult>;
  onAbandon: (input: AbandonSudokuInput) => Promise<SudokuResult>;
};

/** La partida en curso y lo que se puede hacer con ella. */
function useSudokuGame({ initial, onStart, onFinish, onAbandon }: Props) {
  const router = useRouter();
  const { message, setMessage, retry, setRetry, sending, pending, ask } =
    useGameRequest<FinishSudokuInput>("T-2662");
  const { live, setLive, resuming, setResuming, startRun } = useLiveRun(initial.open, openRun);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<SudokuRunView | null>(null);
  const [choice, setChoice] = useState<Choice>({ difficulty: "EASY", assisted: false });
  const [announce, setAnnounce] = useState("");
  const [creditedToday, setCreditedToday] = useState(initial.credited !== null);

  function leave() {
    setLive(null);
    setResuming(false);
    setConfirming(false);
    clearStoredRun(STORAGE);
  }

  function fail(reason: SudokuDenial) {
    setMessage(t(ERROR_COPY[reason]));
    if (reason !== "NOT_SOLVED" && reason !== "INVALID_INPUT" && reason !== "REQUEST_CONFLICT") {
      // Con OPEN_RUN el refresco trae la partida abierta y el aviso de seguirla o abandonarla.
      if (reason !== "OPEN_RUN") leave();
      router.refresh();
    }
  }

  function send(request: FinishSudokuInput) {
    ask(async () => {
      const result = await onFinish(request);
      setRetry(null);
      if (!result.ok) return fail(result.reason);
      leave();
      setDone(result.run);
      if (result.run.points > 0) setCreditedToday(true);
      router.refresh();
    }, request);
  }

  function begin() {
    setAnnounce("");
    setDone(null);
    ask(async () => {
      const result = await onStart({ requestId: crypto.randomUUID(), ...choice });
      if (!result.ok) return fail(result.reason);
      startRun(result.run);
    });
  }

  function abandon() {
    if (!live) return;
    ask(async () => {
      const result = await onAbandon({ runId: live.run.id });
      if (!result.ok) return fail(result.reason);
      leave();
      setAnnounce("");
      router.refresh();
    });
  }

  function store(play: SudokuPlay, text: string) {
    if (!live) return;
    writeStoredRun(STORAGE, { runId: live.run.id, play });
    setLive({ ...live, play });
    setAnnounce(text);
  }

  function move(play: SudokuPlay, text: string) {
    store(play, text);
    setMessage("");
    if (live && looksSolved(play.values, live.run.givens)) {
      send({ runId: live.run.id, grid: play.values, requestId: crypto.randomUUID() });
    }
  }

  return {
    live,
    resuming,
    keepGoing: () => setResuming(false),
    confirming,
    setConfirming,
    done,
    choice,
    setChoice,
    creditedToday,
    status: sending ? t("T-2707") : message || announce,
    setAnnounce,
    pending,
    retry,
    send,
    begin,
    abandon,
    store,
    move,
  };
}

export function Sudoku(props: Props) {
  const { initial } = props;
  const game = useSudokuGame(props);
  const { live, resuming, done, confirming, pending, retry } = game;
  const onBoard = live !== null && !resuming && !done;

  return (
    <section
      id="sudoku"
      data-capa="juego"
      aria-labelledby="sudoku-title"
      className="flex flex-col gap-5 rounded-[var(--radius-cartel)] border-2 border-borde bg-fondo-alterno p-3 sm:p-6"
    >
      <GameHeader titleId="sudoku-title" title={t("T-2677")} description={t("T-2678")} />

      {done ? <Prize points={done.points} /> : live ? <Summary live={live} /> : null}

      {onBoard ? (
        <SudokuBoard
          run={live.run}
          play={live.play}
          paused={confirming}
          locked={pending || retry !== null}
          onMove={game.move}
          onUndo={(play) => game.store(play, "")}
          onAnnounce={game.setAnnounce}
        />
      ) : null}

      {!live && initial.availability === "AVAILABLE" ? (
        <Setup
          choice={game.choice}
          onChoice={game.setChoice}
          creditedToday={game.creditedToday}
          submitLabel={pending ? t("T-2688") : done ? t("T-2711") : t("T-2687")}
          pending={pending}
          onSubmit={game.begin}
        />
      ) : null}

      <output aria-live="polite" className="block min-h-6 text-sm font-semibold">
        {game.status}
      </output>

      <div className="flex flex-wrap gap-2">
        {retry ? (
          <button type="button" onClick={() => game.send(retry)} className="boton-primario">
            {t("T-2663")}
          </button>
        ) : null}
        {resuming && live ? (
          <GameQuestion
            text={t("T-2691", {
              dificultad: difficultyName(live.run.difficulty),
              modo: modeName(live.run.assisted),
            })}
            primary={{ label: t("T-2692"), onClick: game.keepGoing }}
            secondary={{ label: t("T-2693"), onClick: game.abandon, disabled: pending }}
          />
        ) : null}
        {onBoard && (confirming || !retry) ? (
          <Abandon
            confirming={confirming}
            onConfirming={game.setConfirming}
            pending={pending}
            onAbandon={game.abandon}
          />
        ) : null}
      </div>

      {initial.availability !== "AVAILABLE" ? (
        <p className="text-sm">{t(ERROR_COPY[initial.availability])}</p>
      ) : null}

      <Solved solved={initial.solved} />

      <GameRules
        title={t("T-2689")}
        howTo={t("T-2679")}
        prize={t("T-3432")}
        headings={tList("T-2690")}
        rows={SUDOKU_DIFFICULTIES.map((value) => [difficultyName(value), ...SUDOKU_REWARDS[value]])}
      />
    </section>
  );
}
