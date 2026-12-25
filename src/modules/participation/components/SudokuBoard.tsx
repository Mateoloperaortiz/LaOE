"use client";

import { type KeyboardEvent, useRef, useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { ArrowBackUpIcon } from "@/shared/ui/icons/ArrowBackUpIcon";
import { BulbIcon } from "@/shared/ui/icons/BulbIcon";
import { EraserIcon } from "@/shared/ui/icons/EraserIcon";
import { ExclamationMarkIcon } from "@/shared/ui/icons/ExclamationMarkIcon";
import { PencilIcon } from "@/shared/ui/icons/PencilIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { SUDOKU_PEERS, sudokuConflicts } from "../sudoku-engine";
import {
  applySudokuAction,
  isSudokuCellLocked,
  type SudokuAction,
  sudokuMistakes,
  sudokuNoteDigits,
} from "../sudoku-play";
import type { SudokuPlay, SudokuStartedView } from "../sudoku-types";

// Grilla y teclado del Sudoku (ADR-078). La grilla es una sola parada de tabulador con foco
// itinerante; ningún estado va solo en color.

const ROWS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const STEP: Record<string, number> = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
// Icono arriba y texto abajo: a 390 px cuatro controles en fila no caben con el icono al lado.
const CONTROL = "boton-secundario flex-col gap-0.5 rounded-2xl px-1 py-1.5 text-xs";
const NONE: ReadonlySet<number> = new Set();

type CellView = {
  /** "0" si está vacía. */
  digit: string;
  notes: number[];
  given: boolean;
  hinted: boolean;
  /** Su dígito se repite en la fila, la columna o la caja. */
  conflict: boolean;
  /** Solo con ayudas: su dígito no es el de la solución. */
  mistake: boolean;
};

function cellLabel(cell: number, view: CellView): string {
  const [empty, given, conflict, mistake, hinted] = tList("T-2698");
  const parts: string[] = [];
  if (view.digit === "0") {
    parts.push(view.notes.length > 0 ? t("T-2699", { notas: view.notes.join(", ") }) : empty);
  } else {
    parts.push(view.digit);
    if (view.given) parts.push(given);
    if (view.hinted) parts.push(hinted);
    if (view.conflict) parts.push(conflict);
    if (view.mistake) parts.push(mistake);
  }
  return t("T-2697", {
    fila: Math.floor(cell / 9) + 1,
    columna: (cell % 9) + 1,
    contenido: parts.join(", "),
  });
}

function CellMark({ view }: { view: CellView }) {
  if (view.conflict) {
    return (
      <ExclamationMarkIcon
        size={11}
        stroke={3.5}
        className="absolute top-0 right-0 rounded-bl bg-oe-orange text-oe-navy"
      />
    );
  }
  if (view.mistake) {
    return (
      <XIcon
        size={11}
        stroke={3.5}
        className="absolute top-0 right-0 rounded-bl bg-oe-navy text-oe-paper"
      />
    );
  }
  return view.hinted ? (
    <BulbIcon size={11} stroke={2.5} className="absolute top-0.5 right-0.5" />
  ) : null;
}

type GridProps = {
  run: SudokuStartedView;
  play: SudokuPlay;
  selected: number;
  onSelect: (cell: number) => void;
};

// Grilla ARIA con el foco en las casillas. El rol hace que el lector de pantalla entre en modo foco y
// los dígitos lleguen a la página en vez de saltar entre encabezados. Una tabla con estos roles
// también la objeta Biome: las supresiones de abajo son una sola decisión.
function Grid({ run, play, selected, onSelect }: GridProps) {
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  const conflicts = sudokuConflicts(play.values);
  const mistakes = run.solution ? sudokuMistakes(play.values, run.solution) : NONE;
  const related = new Set(SUDOKU_PEERS[selected]);
  const selectedDigit = play.values[selected] ?? "0";

  function viewOf(cell: number): CellView {
    const digit = play.values[cell] ?? "0";
    return {
      digit,
      notes: digit === "0" ? sudokuNoteDigits(play.notes[cell] ?? 0) : [],
      given: run.givens[cell] !== "0",
      hinted: play.hinted.includes(cell),
      conflict: conflicts.has(cell),
      mistake: mistakes.has(cell),
    };
  }

  function tone(cell: number, { digit, given }: CellView): string {
    if (cell === selected) return "bg-oe-yellow text-oe-navy";
    if (digit !== "0" && digit === selectedDigit) return "bg-oe-blue text-oe-navy";
    if (given) return "bg-fondo-suave text-titulo";
    return related.has(cell) ? "bg-oe-yellow/25 text-enlace" : "bg-fondo text-enlace";
  }

  // Las flechas mueven la selección y el foco juntos; las demás teclas suben hasta `SudokuBoard`.
  function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = STEP[event.key];
    if (step === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const column = selected % 9;
    if ((step === -1 && column === 0) || (step === 1 && column === 8)) return;
    const next = selected + step;
    if (next < 0 || next > 80) return;
    onSelect(next);
    cells.current[next]?.focus();
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: una grilla interactiva no tiene elemento HTML propio.
    <div
      role="grid"
      aria-label={t("T-2696")}
      onKeyDown={onGridKey}
      className="w-full border-[3px] border-titulo"
    >
      {ROWS.map((row) => (
        // biome-ignore lint/a11y/useSemanticElements: fila de la grilla ARIA de arriba.
        // biome-ignore lint/a11y/useFocusableInteractive: en una grilla el foco va en las casillas, no en las filas.
        <div role="row" key={row} className="grid grid-cols-9">
          {ROWS.map((column) => {
            const cell = row * 9 + column;
            const view = viewOf(cell);
            const isSelected = cell === selected;
            return (
              // biome-ignore lint/a11y/useSemanticElements: casilla de la grilla ARIA de arriba.
              // biome-ignore lint/a11y/useKeyWithClickEvents: las teclas las atiende la grilla, que es quien mueve el foco.
              <div
                role="gridcell"
                key={column}
                ref={(node) => {
                  cells.current[cell] = node;
                }}
                // Foco itinerante: la grilla es una sola parada de tabulador.
                tabIndex={isSelected ? 0 : -1}
                aria-label={cellLabel(cell, view)}
                aria-selected={isSelected}
                aria-readonly={isSudokuCellLocked(play, run.givens, cell)}
                aria-invalid={view.conflict || view.mistake}
                onClick={() => onSelect(cell)}
                onFocus={() => onSelect(cell)}
                className={`relative flex aspect-square w-full cursor-pointer select-none items-center justify-center text-lg tabular-nums outline-offset-[-3px] focus-visible:outline-3 focus-visible:outline-oe-orange motion-safe:transition-colors sm:text-2xl ${
                  view.given ? "font-extrabold" : "font-medium"
                } ${tone(cell, view)} border border-borde ${
                  column % 3 === 2 && column !== 8 ? "border-r-[3px] border-r-titulo" : ""
                } ${row % 3 === 2 && row !== 8 ? "border-b-[3px] border-b-titulo" : ""}`}
              >
                {view.digit !== "0" ? <span aria-hidden="true">{view.digit}</span> : null}
                {view.notes.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className={`grid h-full w-full grid-cols-3 place-items-center p-px text-[0.5625rem] leading-none font-semibold sm:text-xs ${
                      isSelected ? "text-oe-navy" : "text-tinta-suave"
                    }`}
                  >
                    {DIGITS.map((note) => (
                      <span key={note}>{view.notes.includes(note) ? note : ""}</span>
                    ))}
                  </span>
                ) : null}
                <CellMark view={view} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

type DigitKeysProps = { values: string; pencil: boolean; onDigit: (digit: number) => void };

function DigitKeys({ values, pencil, onDigit }: DigitKeysProps) {
  return (
    <div className="grid grid-cols-9 gap-1">
      {DIGITS.map((digit) => (
        <button
          key={digit}
          type="button"
          onClick={() => onDigit(digit)}
          // Con los nueve puestos ya no queda dónde escribirlo; como nota sigue sirviendo.
          disabled={!pencil && values.split(String(digit)).length - 1 >= 9}
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-titulo text-xl font-semibold text-titulo tabular-nums hover:bg-fondo-suave disabled:border-borde disabled:text-tinta-suave"
        >
          {digit}
        </button>
      ))}
    </div>
  );
}

/** Lo que se anuncia de una jugada que entró; vacío si no hay nada que avisar. */
function moveText(action: SudokuAction, values: string, solution: string | null): string {
  if (action.type === "hint") {
    return t("T-2705", {
      fila: Math.floor(action.cell / 9) + 1,
      columna: (action.cell % 9) + 1,
      n: action.digit,
    });
  }
  if (action.type !== "digit") return "";
  if (sudokuConflicts(values).has(action.cell)) return t("T-2703", { n: action.digit });
  return solution && solution[action.cell] !== String(action.digit)
    ? t("T-2704", { n: action.digit })
    : "";
}

type Props = {
  run: SudokuStartedView;
  play: SudokuPlay;
  /** A la espera de confirmar el abandono: ni siquiera atiende el teclado. */
  paused: boolean;
  /** Con un envío en curso o por repetir. */
  locked: boolean;
  onMove: (play: SudokuPlay, announce: string) => void;
  onUndo: (play: SudokuPlay) => void;
  onAnnounce: (text: string) => void;
};

/** La casilla elegida, el lápiz y la pila de deshacer viven acá: no se guardan en el navegador. */
export function SudokuBoard({ run, play, paused, locked, onMove, onUndo, onAnnounce }: Props) {
  const [selected, setSelected] = useState(() => Math.max(0, play.values.indexOf("0")));
  const [pencil, setPencil] = useState(false);
  const [history, setHistory] = useState<SudokuPlay[]>([]);
  const [eraseLabel, pencilLabel, undoLabel, hintLabel] = tList("T-2701");
  const disabled = paused || locked;

  function act(action: SudokuAction) {
    if (disabled) return;
    const next = applySudokuAction(play, run.givens, action);
    if (!next) return;
    setHistory([...history, play]);
    onMove(next, moveText(action, next.values, run.solution));
  }

  function digit(value: number) {
    act({ type: pencil ? "note" : "digit", cell: selected, digit: value });
  }

  function erase() {
    act({ type: "erase", cell: selected });
  }

  function undo() {
    const previous = history.at(-1);
    if (disabled || !previous) return;
    setHistory(history.slice(0, -1));
    onUndo(previous);
  }

  function hint() {
    if (!run.solution) return;
    const solved = run.solution[selected];
    // Una casilla fija o que ya tiene su dígito no necesita pista.
    if (isSudokuCellLocked(play, run.givens, selected) || play.values[selected] === solved) {
      onAnnounce(t("T-2706"));
      return;
    }
    act({ type: "hint", cell: selected, digit: Number(solved) });
  }

  // Teclado físico: dígitos, borrar, notas y deshacer. Las flechas las atiende la grilla.
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (paused || event.altKey) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
      return;
    }
    if (event.metaKey || event.ctrlKey) return;
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      digit(Number(event.key));
    } else if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") {
      event.preventDefault();
      erase();
    } else if (event.key.toLowerCase() === "n") {
      event.preventDefault();
      setPencil((value) => !value);
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: el contenedor solo escucha las teclas que burbujean desde la grilla y el teclado en pantalla, que son los controles con foco.
    <div onKeyDown={onKey}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        <Grid run={run} play={play} selected={selected} onSelect={setSelected} />

        <fieldset disabled={disabled} className="flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">{t("T-2700")}</legend>
          <DigitKeys values={play.values} pencil={pencil} onDigit={digit} />
          <div className={`grid gap-2 ${run.assisted ? "grid-cols-4" : "grid-cols-3"}`}>
            <button type="button" onClick={erase} className={CONTROL}>
              <EraserIcon />
              {eraseLabel}
            </button>
            <button
              type="button"
              aria-pressed={pencil}
              onClick={() => setPencil((value) => !value)}
              className={`${CONTROL} ${pencil ? "bg-oe-yellow text-oe-navy" : ""}`}
            >
              <PencilIcon />
              {pencilLabel}
            </button>
            <button
              type="button"
              onClick={undo}
              disabled={history.length === 0}
              className={`${CONTROL} disabled:border-borde disabled:text-tinta-suave`}
            >
              <ArrowBackUpIcon />
              {undoLabel}
            </button>
            {run.assisted ? (
              <button type="button" onClick={hint} className={CONTROL}>
                <BulbIcon />
                {hintLabel}
              </button>
            ) : null}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
