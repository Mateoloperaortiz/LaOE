import { SUDOKU_DENIAL_COPY } from "@domain/participation/denial-copy";
import { looksSolved, SUDOKU_RULES_VERSION } from "@domain/participation/sudoku-engine";
import {
  applySudokuAction,
  isSudokuCellLocked,
  newSudokuPlay,
  restoreSudokuPlay,
  type SudokuAction,
} from "@domain/participation/sudoku-play";
import type {
  SudokuDifficulty,
  SudokuPlay,
  SudokuResult,
  SudokuRunView,
  SudokuStartedView,
  SudokuStartResult,
} from "@domain/participation/sudoku-types";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { Alert } from "react-native";
import { t, tList } from "../copy";
import { useGame } from "./game";
import { clearGame, saveGame, useSavedRun } from "./savedGame";

export type SudokuBoard = {
  run: SudokuStartedView;
  play: SudokuPlay;
  history: SudokuPlay[];
  selected: number;
  pencil: boolean;
};
export type SudokuGame = ReturnType<typeof useSudoku>;

function restoreBoard(run: SudokuStartedView, saved: unknown): SudokuBoard {
  const play = restoreSudokuPlay(saved, run.givens) ?? newSudokuPlay(run.givens);
  return { run, play, history: [], selected: Math.max(play.values.indexOf("0"), 0), pencil: false };
}

export function useSudoku(onSessionExpired: () => void) {
  const controller = useGame("sudoku", onSessionExpired);
  const { locked } = controller;
  const [difficulty, setDifficulty] = useState<SudokuDifficulty>("EASY");
  const [assisted, setAssisted] = useState(false);
  const [finished, setFinished] = useState<SudokuRunView | null>(null);
  const run = controller.day?.open;
  const [board, setBoard] = useSavedRun("sudoku", SUDOKU_RULES_VERSION, run, restoreBoard);
  const selected = board?.selected ?? 0;
  const pencil = board?.pencil ?? false;
  function finish(result: SudokuResult) {
    if (!result.ok) {
      controller.setMessage(t(SUDOKU_DENIAL_COPY[result.reason]));
      if (["INVALID_INPUT", "NOT_SOLVED", "REQUEST_CONFLICT"].includes(result.reason)) return;
    }
    const solved = result.ok && result.run.status === "SOLVED" ? result.run : null;
    clearGame("sudoku");
    setBoard(null);
    if (solved) setFinished(solved);
    controller.updateDay((day) => {
      const closed = { ...day, open: null };
      if (!solved) return closed;
      const d = solved.difficulty;
      return {
        ...closed,
        credited: solved.points > 0 ? solved : day.credited,
        solved: { ...day.solved, [d]: day.solved[d] + 1 },
      };
    });
  }
  function submit(current: SudokuBoard) {
    controller.send<SudokuResult>(
      "finish",
      { runId: current.run.id, grid: current.play.values, requestId: randomUUID() },
      finish,
    );
  }
  function act(action: SudokuAction) {
    if (!board || locked || controller.day?.availability !== "AVAILABLE") return;
    const play = applySudokuAction(board.play, board.run.givens, action);
    if (!play) return;
    const next = { ...board, play, history: [...board.history.slice(-149), board.play] };
    setBoard(next);
    saveGame("sudoku", board.run.id, play);
    if (looksSolved(play.values, board.run.givens)) submit(next);
  }
  function undo() {
    if (!board || locked) return;
    const previous = board.history.at(-1);
    if (!previous) return;
    saveGame("sudoku", board.run.id, previous);
    setBoard({ ...board, play: previous, history: board.history.slice(0, -1) });
  }
  function abandon() {
    if (!board || locked) return;
    const [confirm, cancel] = tList("T-2695");
    Alert.alert(t("T-2693"), t("T-2694"), [
      { text: cancel, style: "cancel" },
      {
        text: confirm,
        style: "destructive",
        onPress: () => controller.send<SudokuResult>("abandon", { runId: board.run.id }, finish),
      },
    ]);
  }
  function begin() {
    controller.send<SudokuStartResult>(
      "start",
      { difficulty, assisted, requestId: randomUUID() },
      (result) => {
        if (!result.ok) {
          controller.setMessage(t(SUDOKU_DENIAL_COPY[result.reason]));
          return;
        }
        setFinished(null);
        controller.updateDay((day) => ({ ...day, open: result.run }));
      },
    );
  }
  return {
    controller: controller,
    locked,
    run,
    board,
    done: finished?.day === controller.day?.day ? finished : null,
    difficulty,
    setDifficulty,
    assisted,
    setAssisted,
    pencil,
    togglePencil: () => setBoard((current) => current && { ...current, pencil: !current.pencil }),
    selected,
    setSelected: (cell: number) => setBoard((current) => current && { ...current, selected: cell }),
    editable:
      board !== null && !locked && !isSudokuCellLocked(board.play, board.run.givens, selected),
    act,
    undo,
    submit,
    abandon,
    begin,
  };
}
