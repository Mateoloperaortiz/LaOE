import { Switch, View } from "react-native";
import { SUDOKU_DENIAL_COPY } from "@/modules/participation/denial-copy";
import {
  looksSolved,
  SUDOKU_DIFFICULTIES,
  SUDOKU_RULES_VERSION,
  sudokuReward,
} from "@/modules/participation/sudoku-engine";
import { countSudokuEmptyCells } from "@/modules/participation/sudoku-play";
import type { TodaySudoku } from "@/modules/participation/sudoku-types";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Label } from "../theme";
import { prizeLabel } from "./prizeLabel";
import { Button, GameWorkspace, Stage, styles } from "./Stage";
import { SudokuGrid } from "./SudokuGrid";
import { type SudokuBoard, type SudokuGame, useSudoku } from "./useSudoku";

const keypad = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
];

function Keypad({ game: { editable, act, pencil, selected } }: { game: SudokuGame }) {
  const digitButton = (digit: number) => (
    <Button
      small
      key={digit}
      label={String(digit)}
      disabled={!editable}
      onPress={() => act({ type: pencil ? "note" : "digit", digit, cell: selected })}
    />
  );
  if (!isTabletDevice) return <View style={styles.row}>{keypad.flat().map(digitButton)}</View>;
  return (
    <View style={{ width: "100%", maxWidth: 285, gap: 6 }}>
      {keypad.map((digits) => (
        <View key={digits[0]} style={{ flexDirection: "row", gap: 6 }}>
          {digits.map((digit) => (
            <View key={digit} style={{ flex: 1 }}>
              {digitButton(digit)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Controls({ game, board }: { game: SudokuGame; board: SudokuBoard }) {
  const { locked, editable, act, selected } = game;
  const [erase, pencil, undo, hint] = tList("T-2701");
  const { solution, givens } = board.run;
  return (
    <>
      <Keypad game={game} />
      <View style={styles.row}>
        <Button
          small
          label={erase}
          disabled={!editable}
          onPress={() => act({ type: "erase", cell: selected })}
        />
        <Button
          small
          label={pencil}
          selected={game.pencil}
          disabled={locked}
          onPress={game.togglePencil}
        />
        <Button small label={undo} disabled={locked || !board.history.length} onPress={game.undo} />
        {solution && (
          <Button
            small
            label={hint}
            disabled={!editable}
            onPress={() => act({ type: "hint", cell: selected, digit: Number(solution[selected]) })}
          />
        )}
      </View>
      {looksSolved(board.play.values, givens) && !game.controller.retry && (
        <Button label={t("T-2663")} disabled={locked} onPress={() => game.submit(board)} />
      )}
      <Button small label={t("T-2693")} onPress={game.abandon} disabled={locked} />
    </>
  );
}

function OpenBoard({ game, board }: { game: SudokuGame; board: SudokuBoard }) {
  const { difficulty, assisted } = board.run;
  return (
    <>
      <Label kind="section">
        {tList("T-2681")[SUDOKU_DIFFICULTIES.indexOf(difficulty)]} ·{" "}
        {tList("T-2683")[assisted ? 1 : 0]}
      </Label>
      <Label>{t("T-2702", { n: countSudokuEmptyCells(board.play.values) })}</Label>
      <SudokuGrid board={board} select={game.setSelected} />
    </>
  );
}

function Options({ game }: { game: SudokuGame }) {
  const { done, assisted } = game;
  const names = tList("T-2681");
  const modes = tList("T-2683");
  return (
    <>
      {done && (
        <Label>
          {done.points ? t("T-2708", { premio: prizeLabel(done.points) }) : t("T-2709")}
        </Label>
      )}
      <Label kind="section">{t("T-2680")}</Label>
      <View style={styles.row}>
        {SUDOKU_DIFFICULTIES.map((d, i) => (
          <Button
            key={d}
            label={names[i]}
            small
            selected={d === game.difficulty}
            disabled={game.locked}
            onPress={() => game.setDifficulty(d)}
          />
        ))}
      </View>
      <View style={styles.row}>
        <Switch accessibilityLabel={modes[1]} value={assisted} onValueChange={game.setAssisted} />
        <Label>{modes[assisted ? 1 : 0]}</Label>
      </View>
    </>
  );
}

function Start({ game, credited }: { game: SudokuGame; credited: boolean }) {
  const { difficulty, assisted } = game;
  return (
    <>
      <Label kind="secondary">{tList("T-2684")[assisted ? 1 : 0]}</Label>
      <Label>
        {credited
          ? t("T-2710")
          : t("T-2686", { premio: prizeLabel(sudokuReward(difficulty, assisted)) })}
      </Label>
      <Button label={t("T-2687")} disabled={game.locked} onPress={game.begin} />
    </>
  );
}

function Statistics({ solved }: { solved: TodaySudoku["solved"] }) {
  const names = tList("T-2681");
  return (
    <>
      <Label kind="section">{t("T-2720")}</Label>
      <Label>{SUDOKU_DIFFICULTIES.map((d, i) => `${names[i]} · ${solved[d]}`).join("    ")}</Label>
    </>
  );
}

function Today({ game, day }: { game: SudokuGame; day: TodaySudoku }) {
  const { board, run } = game;
  const statistics = <Statistics solved={day.solved} />;
  const blocked =
    day.availability !== "AVAILABLE"
      ? SUDOKU_DENIAL_COPY[day.availability]
      : run && run.rulesVersion !== SUDOKU_RULES_VERSION && "T-2717";
  if (blocked)
    return (
      <>
        <Label>{t(blocked)}</Label>
        {statistics}
      </>
    );
  if (run && !board) return statistics;
  return (
    <GameWorkspace
      board={board ? <OpenBoard game={game} board={board} /> : <Options game={game} />}
    >
      {board ? (
        <Controls game={game} board={board} />
      ) : (
        <Start game={game} credited={!!day.credited} />
      )}
      {statistics}
    </GameWorkspace>
  );
}

export function Sudoku() {
  const game = useSudoku();
  const { controller } = game;
  return (
    <Stage title={t("T-2677")} description={t("T-2678")} controller={controller}>
      {controller.day && <Today game={game} day={controller.day} />}
    </Stage>
  );
}
