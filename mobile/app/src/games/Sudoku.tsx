import {
  looksSolved,
  SUDOKU_DIFFICULTIES,
  SUDOKU_RULES_VERSION,
  sudokuConflicts,
  sudokuReward,
} from "@domain/participation/sudoku-engine";
import {
  applySudokuAction,
  isSudokuCellLocked,
  newSudokuPlay,
  restoreSudokuPlay,
  type SudokuAction,
  sudokuEmptyCells,
  sudokuMistakes,
  sudokuNoteDigits,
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
import { Alert, Pressable, Switch, Text, useWindowDimensions, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { sudokuError } from "./errors";
import {
  Button,
  type GameProps,
  GameWorkspace,
  Label,
  reward,
  Stage,
  styles,
  useGame,
} from "./game";
import { clearGame, readGame, saveGame } from "./savedGame";

const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9];
type Board = { run: SudokuStartedView; play: SudokuPlay; history: SudokuPlay[] };
export function Sudoku({ onSessionExpired }: GameProps) {
  const c = useGame("sudoku", onSessionExpired);
  const colors = useColors();
  const { height } = useWindowDimensions();
  const boardWidth = isTabletDevice ? Math.max(396, Math.min(500, height - 360)) : 500;
  const [difficulty, setDifficulty] = useState<SudokuDifficulty>("EASY");
  const [assisted, setAssisted] = useState(false);
  const [pencil, setPencil] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [selected, setSelected] = useState(0);
  const [finishedRun, setDone] = useState<SudokuRunView | null>(null);
  const done = finishedRun?.day === c.day?.day ? finishedRun : null;
  const names = tList("T-2681"),
    modes = tList("T-2683"),
    controls = tList("T-2701"),
    statuses = tList("T-2698");
  const locked = c.busy || !!c.retry;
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
  const conflicts = board ? sudokuConflicts(board.play.values) : new Set<number>();
  const mistakes = board?.run.solution
    ? sudokuMistakes(board.play.values, board.run.solution)
    : new Set<number>();
  const editable =
    board !== null && !locked && !isSudokuCellLocked(board.play, board.run.givens, selected);
  function finish(result: SudokuResult) {
    if (!result.ok) {
      c.setMessage(t(sudokuError[result.reason]));
      if (["INVALID_INPUT", "NOT_SOLVED", "REQUEST_CONFLICT"].includes(result.reason)) return;
    }
    clearGame("sudoku");
    setBoard(null);
    c.setDay((day) => {
      if (!day) return day;
      if (!result.ok || result.run.status !== "SOLVED") return { ...day, open: null };
      const d = result.run.difficulty;
      return {
        ...day,
        open: null,
        credited: result.run.points > 0 ? result.run : day.credited,
        solved: { ...day.solved, [d]: day.solved[d] + 1 },
      };
    });
    if (result.ok && result.run.status === "SOLVED") setDone(result.run);
  }
  function submit(current: Board) {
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
        setDone(null);
        c.setDay((day) => day && { ...day, open: result.run });
      },
    );
  }
  const digitButton = (d: number) => (
    <Button
      small
      key={d}
      label={String(d)}
      disabled={!editable}
      onPress={() => act({ type: pencil ? "note" : "digit", digit: d, cell: selected })}
    />
  );
  const statistics = (
    <>
      <Label variant="heading">{t("T-2720")}</Label>
      <Label>
        {SUDOKU_DIFFICULTIES.map((d, i) => `${names[i]} · ${c.day?.solved[d] ?? 0}`).join("    ")}
      </Label>
    </>
  );
  return (
    <Stage title={t("T-2677")} description={t("T-2678")} controller={c}>
      {c.day && (
        <>
          {c.day.availability !== "AVAILABLE" ? (
            <Label>{t(sudokuError[c.day.availability])}</Label>
          ) : run && run.rulesVersion !== SUDOKU_RULES_VERSION ? (
            <Label>{t("T-2717")}</Label>
          ) : board ? (
            <GameWorkspace
              board={
                <>
                  <Label variant="heading">
                    {names[SUDOKU_DIFFICULTIES.indexOf(board.run.difficulty)]} ·{" "}
                    {modes[board.run.assisted ? 1 : 0]}
                  </Label>
                  <Label>{t("T-2702", { n: sudokuEmptyCells(board.play.values) })}</Label>
                  <View
                    style={[
                      styles.board,
                      { gap: 0, borderWidth: 2, borderColor: colors.action, maxWidth: boardWidth },
                    ]}
                  >
                    {numbers.map((r) => (
                      <View key={r} style={{ flexDirection: "row" }}>
                        {numbers.map((col) => {
                          const cell = (r - 1) * 9 + col - 1;
                          const value = board.play.values[cell] ?? "0";
                          const fixed = board.run.givens[cell] !== "0";
                          const hinted = board.play.hinted.includes(cell);
                          const bad = conflicts.has(cell) || mistakes.has(cell);
                          const notes = sudokuNoteDigits(board.play.notes[cell] ?? 0).join("");
                          const detail = [
                            value === "0"
                              ? notes
                                ? t("T-2699", { notas: notes })
                                : statuses[0]
                              : value,
                            fixed ? statuses[1] : "",
                            hinted ? statuses[4] : "",
                            bad ? (mistakes.has(cell) ? statuses[3] : statuses[2]) : "",
                          ]
                            .filter(Boolean)
                            .join(", ");
                          return (
                            <Pressable
                              key={cell}
                              accessibilityRole="button"
                              accessibilityState={{ selected: cell === selected }}
                              accessibilityLabel={t("T-2697", {
                                fila: r,
                                columna: col,
                                contenido: detail,
                              })}
                              onPress={() => setSelected(cell)}
                              style={{
                                flex: 1,
                                aspectRatio: 1,
                                alignItems: "center",
                                justifyContent: "center",
                                borderRightWidth: col === 9 ? 0 : col % 3 === 0 ? 2 : 0.5,
                                borderBottomWidth: r === 9 ? 0 : r % 3 === 0 ? 2 : 0.5,
                                borderColor: colors.muted,
                                backgroundColor:
                                  cell === selected
                                    ? colors.action
                                    : fixed
                                      ? colors.panel
                                      : colors.surface,
                              }}
                            >
                              <Text
                                adjustsFontSizeToFit
                                numberOfLines={2}
                                style={{
                                  fontSize: value === "0" ? 10 : 21,
                                  fontWeight: fixed || hinted ? "800" : "500",
                                  color:
                                    cell === selected
                                      ? colors.onAction
                                      : bad
                                        ? colors.error
                                        : colors.ink,
                                  textDecorationLine: bad ? "underline" : "none",
                                }}
                              >
                                {value === "0" ? notes : value}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </>
              }
            >
              {isTabletDevice ? (
                <View style={{ width: "100%", maxWidth: 285, gap: 6 }}>
                  {[0, 3, 6].map((offset) => (
                    <View key={offset} style={{ flexDirection: "row", gap: 6 }}>
                      {numbers.slice(offset, offset + 3).map((d) => (
                        <View key={d} style={{ flex: 1 }}>
                          {digitButton(d)}
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.row}>{numbers.map(digitButton)}</View>
              )}
              <View style={styles.row}>
                <Button
                  small
                  label={controls[0]}
                  disabled={!editable}
                  onPress={() => act({ type: "erase", cell: selected })}
                />
                <Button
                  small
                  label={controls[1]}
                  selected={pencil}
                  disabled={locked}
                  onPress={() => setPencil(!pencil)}
                />
                <Button
                  small
                  label={controls[2]}
                  disabled={locked || !board.history.length}
                  onPress={undo}
                />
                {board.run.solution && (
                  <Button
                    small
                    label={controls[3]}
                    disabled={!editable}
                    onPress={() =>
                      act({
                        type: "hint",
                        cell: selected,
                        digit: Number(board.run.solution?.[selected]),
                      })
                    }
                  />
                )}
              </View>
              {looksSolved(board.play.values, board.run.givens) && !c.retry && (
                <Button label={t("T-2663")} disabled={locked} onPress={() => submit(board)} />
              )}
              <Button small label={t("T-2693")} onPress={abandon} disabled={locked} />
              {statistics}
            </GameWorkspace>
          ) : (
            !run && (
              <GameWorkspace
                board={
                  <>
                    {done && (
                      <Label>
                        {done.points ? t("T-2708", { premio: reward(done.points) }) : t("T-2709")}
                      </Label>
                    )}
                    <Label variant="heading">{t("T-2680")}</Label>
                    <View style={styles.row}>
                      {SUDOKU_DIFFICULTIES.map((d, i) => (
                        <Button
                          key={d}
                          label={names[i]}
                          small
                          selected={d === difficulty}
                          disabled={locked}
                          onPress={() => setDifficulty(d)}
                        />
                      ))}
                    </View>
                    <View style={styles.row}>
                      <Switch
                        accessibilityLabel={modes[1]}
                        value={assisted}
                        onValueChange={setAssisted}
                      />
                      <Label>{modes[assisted ? 1 : 0]}</Label>
                    </View>
                  </>
                }
              >
                <Label muted>{tList("T-2684")[assisted ? 1 : 0]}</Label>
                <Label>
                  {c.day.credited
                    ? t("T-2710")
                    : t("T-2686", { premio: reward(sudokuReward(difficulty, assisted)) })}
                </Label>
                <Button label={t("T-2687")} disabled={locked} onPress={begin} />
                {statistics}
              </GameWorkspace>
            )
          )}
          {(c.day.availability !== "AVAILABLE" ||
            (run && (run.rulesVersion !== SUDOKU_RULES_VERSION || !board))) &&
            statistics}
        </>
      )}
    </Stage>
  );
}
