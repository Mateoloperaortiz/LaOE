"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
import { prizeLabel } from "./game-copy";
import { RewardTable } from "./RewardTable";
import { SudokuBoard } from "./SudokuBoard";
import { clearStoredRun, readStoredRun, writeStoredRun } from "./stored-run";
import { useGameRequest } from "./use-game";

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

function Rules() {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t("T-2689")}</summary>
      <p className="mt-2 max-w-prose text-tinta-suave">{t("T-2679")}</p>
      <p className="mt-3 max-w-prose font-semibold">{t("T-3432")}</p>
      <RewardTable
        caption={t("T-2689")}
        headings={tList("T-2690")}
        rows={SUDOKU_DIFFICULTIES.map((value) => [difficultyName(value), ...SUDOKU_REWARDS[value]])}
        className="mt-3 w-full max-w-prose"
      />
    </details>
  );
}

type Props = {
  initial: TodaySudoku;
  onStart: (input: StartSudokuInput) => Promise<SudokuStartResult>;
  onFinish: (input: FinishSudokuInput) => Promise<SudokuResult>;
  onAbandon: (input: AbandonSudokuInput) => Promise<SudokuResult>;
};

export function Sudoku({ initial, onStart, onFinish, onAbandon }: Props) {
  const router = useRouter();
  const { message, setMessage, retry, setRetry, sending, pending, ask } =
    useGameRequest<FinishSudokuInput>("T-2662");
  const adopted = useRef<string | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [resuming, setResuming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<SudokuRunView | null>(null);
  const [choice, setChoice] = useState<Choice>({ difficulty: "EASY", assisted: false });
  const [announce, setAnnounce] = useState("");
  const [creditedToday, setCreditedToday] = useState(initial.credited !== null);
  const available = initial.availability === "AVAILABLE";
  const playing = live !== null && !resuming && !confirming && !done;
  const [confirmar, seguir] = tList("T-2695");

  // `adopted` evita que un refresco del servidor reabra el aviso sobre la partida que se está jugando.
  useEffect(() => {
    const open = initial.open;
    if (!open || adopted.current === open.id) return;
    adopted.current = open.id;
    setLive(openRun(open));
    setResuming(true);
  }, [initial.open]);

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
      adopted.current = result.run.id;
      setLive(openRun(result.run));
      setResuming(false);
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

  function store(run: SudokuStartedView, play: SudokuPlay, text: string) {
    writeStoredRun(STORAGE, { runId: run.id, play });
    setLive({ run, play });
    setAnnounce(text);
  }

  function move(run: SudokuStartedView, play: SudokuPlay, text: string) {
    store(run, play, text);
    setMessage("");
    if (looksSolved(play.values, run.givens)) {
      send({ runId: run.id, grid: play.values, requestId: crypto.randomUUID() });
    }
  }

  return (
    <section
      id="sudoku"
      data-capa="juego"
      aria-labelledby="sudoku-title"
      className="flex flex-col gap-5 rounded-[var(--radius-cartel)] border-2 border-borde bg-fondo-alterno p-3 sm:p-6"
    >
      <header className="flex flex-col gap-2">
        <h2 id="sudoku-title" className="text-display-md">
          {t("T-2677")}
        </h2>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-2678")}</p>
      </header>

      {live && !done ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm font-semibold">
          <p>
            {difficultyName(live.run.difficulty)} · {modeName(live.run.assisted)}
          </p>
          <p className="text-tinta-suave">
            {t("T-2702", { n: sudokuEmptyCells(live.play.values) })}
          </p>
        </div>
      ) : null}

      {live && !resuming && !done ? (
        <SudokuBoard
          run={live.run}
          play={live.play}
          paused={confirming}
          locked={pending || retry !== null}
          onMove={(play, text) => move(live.run, play, text)}
          onUndo={(play) => store(live.run, play, "")}
          onAnnounce={setAnnounce}
        />
      ) : null}

      {done ? (
        <p className="text-sm font-semibold">
          {done.points > 0 ? t("T-2708", { premio: prizeLabel(done.points) }) : t("T-2709")}
        </p>
      ) : null}

      {!live && available ? (
        <Setup
          choice={choice}
          onChoice={setChoice}
          creditedToday={creditedToday}
          submitLabel={pending ? t("T-2688") : done ? t("T-2711") : t("T-2687")}
          pending={pending}
          onSubmit={begin}
        />
      ) : null}

      <output aria-live="polite" className="block min-h-6 text-sm font-semibold">
        {sending ? t("T-2707") : message || announce}
      </output>

      <div className="flex flex-wrap gap-2">
        {retry ? (
          <button type="button" onClick={() => send(retry)} className="boton-primario">
            {t("T-2663")}
          </button>
        ) : null}
        {resuming && live ? (
          <>
            <p className="w-full text-sm">
              {t("T-2691", {
                dificultad: difficultyName(live.run.difficulty),
                modo: modeName(live.run.assisted),
              })}
            </p>
            <button type="button" onClick={() => setResuming(false)} className="boton-primario">
              {t("T-2692")}
            </button>
            <button type="button" onClick={abandon} disabled={pending} className="boton-secundario">
              {t("T-2693")}
            </button>
          </>
        ) : null}
        {playing && !retry ? (
          <button type="button" onClick={() => setConfirming(true)} className="boton-secundario">
            {t("T-2693")}
          </button>
        ) : null}
        {confirming && live ? (
          <>
            <p className="w-full text-sm">{t("T-2694")}</p>
            <button type="button" onClick={abandon} disabled={pending} className="boton-primario">
              {confirmar}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="boton-secundario">
              {seguir}
            </button>
          </>
        ) : null}
      </div>

      {!available ? (
        <p className="text-sm">
          {initial.availability === "NOT_ELIGIBLE" ? t("T-2716") : t("T-2715")}
        </p>
      ) : null}

      <Solved solved={initial.solved} />

      <Rules />
    </section>
  );
}
