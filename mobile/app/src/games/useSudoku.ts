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
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { t, tList } from "../copy";
import { sudokuError } from "./errors";
import { useGame } from "./game";
import { clearGame, readGame, saveGame } from "./savedGame";

export type SudokuBoard = { run: SudokuStartedView; play: SudokuPlay; history: SudokuPlay[] };
export type SudokuGame = ReturnType<typeof useSudoku>;

export function useSudoku(onSessionExpired: () => void) {
  const c = useGame("sudoku", onSessionExpired);
  const { locked } = c;
  const [difficulty, setDifficulty] = useState<SudokuDifficulty>("EASY");
  const [assisted, setAssisted] = useState(false);
  const [pencil, setPencil] = useState(false);
  const [board, setBoard] = useState<SudokuBoard | null>(null);
  const [selected, setSelected] = useState(0);
  const [finished, setFinished] = useState<SudokuRunView | null>(null);
  const run = c.day?.open;
  const adopted = board?.run.id;
  useEffect(() => {
    if (!run) {
      setBoard(null);
      return;
    }
    if (adopted === run.id) return;
    let mounted = true;
    void readGame("sudoku", run.id).then((raw) => {
      if (!mounted || run.rulesVersion !== SUDOKU_RULES_VERSION) return;
      const play = restoreSudokuPlay(raw, run.givens) ?? newSudokuPlay(run.givens);
      setBoard((previous) => (previous?.run.id === run.id ? previous : { run, play, history: [] }));
      setSelected(Math.max(play.values.indexOf("0"), 0));
      setPencil(false);
    });
    return () => {
      mounted = false;
    };
  }, [run, adopted]);
  function finish(result: SudokuResult) {
    if (!result.ok) {
      c.setMessage(t(sudokuError[result.reason]));
      if (["INVALID_INPUT", "NOT_SOLVED", "REQUEST_CONFLICT"].includes(result.reason)) return;
    }
    const solved = result.ok && result.run.status === "SOLVED" ? result.run : null;
    clearGame("sudoku");
    setBoard(null);
    if (solved) setFinished(solved);
    c.setDay((day) => {
      if (!day) return day;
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
    c.send<SudokuResult>(
      "finish",
      { runId: current.run.id, grid: current.play.values, requestId: randomUUID() },
      finish,
    );
  }
  function act(action: SudokuAction) {
    if (!board || locked || c.day?.availability !== "AVAILABLE") return;
    const play = applySudokuAction(board.play, board.run.givens, action);
    if (!play) return;
    const next = { ...board, play, history: [...board.history.slice(-149), board.play] };
    setBoard(next);
    saveGame("sudoku", board.run.id, play);
    if (looksSolved(play.values, board.run.givens)) submit(next);
  }
  function undo() {
    if (!board || locked) return;
    const prev = board.history.at(-1);
    if (!prev) return;
    saveGame("sudoku", board.run.id, prev);
    setBoard({ ...board, play: prev, history: board.history.slice(0, -1) });
  }
  function abandon() {
    if (!board || locked) return;
    const [confirm, cancel] = tList("T-2695");
    Alert.alert(t("T-2693"), t("T-2694"), [
      { text: cancel, style: "cancel" },
      {
        text: confirm,
        style: "destructive",
        onPress: () => c.send<SudokuResult>("abandon", { runId: board.run.id }, finish),
      },
    ]);
  }
  function begin() {
    c.send<SudokuStartResult>(
      "start",
      { difficulty, assisted, requestId: randomUUID() },
      (result) => {
        if (!result.ok) {
          c.setMessage(t(sudokuError[result.reason]));
          return;
        }
        setFinished(null);
        c.setDay((day) => day && { ...day, open: result.run });
      },
    );
  }
  return {
    controller: c,
    locked,
    run,
    board,
    done: finished?.day === c.day?.day ? finished : null,
    difficulty,
    setDifficulty,
    assisted,
    setAssisted,
    pencil,
    togglePencil: () => setPencil(!pencil),
    selected,
    setSelected,
    editable:
      board !== null && !locked && !isSudokuCellLocked(board.play, board.run.givens, selected),
    act,
    undo,
    submit,
    abandon,
    begin,
  };
}
