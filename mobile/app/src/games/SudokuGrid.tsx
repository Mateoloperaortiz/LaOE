import { sudokuConflicts } from "@domain/participation/sudoku-engine";
import { sudokuMistakes, sudokuNoteDigits } from "@domain/participation/sudoku-play";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { styles } from "./game";
import type { SudokuBoard } from "./useSudoku";

const lines = [0, 1, 2, 3, 4, 5, 6, 7, 8];
type Marks = { conflicts: Set<number>; mistakes: Set<number> };

function describeCell({ run, play }: SudokuBoard, { conflicts, mistakes }: Marks, cell: number) {
  const [emptyLabel, givenLabel, conflictLabel, mistakeLabel, hintLabel] = tList("T-2698");
  const digit = play.values[cell] ?? "0";
  const filled = digit !== "0";
  const notes = sudokuNoteDigits(play.notes[cell] ?? 0).join("");
  const fixed = run.givens[cell] !== "0";
  const hinted = play.hinted.includes(cell);
  const wrong = mistakes.has(cell);
  const bad = wrong || conflicts.has(cell);
  const pencilled = notes ? t("T-2699", { notas: notes }) : emptyLabel;
  const detail = [
    filled ? digit : pencilled,
    fixed && givenLabel,
    hinted && hintLabel,
    bad && (wrong ? mistakeLabel : conflictLabel),
  ]
    .filter(Boolean)
    .join(", ");
  return { filled, text: filled ? digit : notes, fixed, bold: fixed || hinted, bad, detail };
}

const divider = (line: number) => (line === 8 ? 0 : line % 3 === 2 ? 2 : 0.5);

function Cell({
  content: { filled, text, fixed, bold, bad, detail },
  row,
  column,
  selected,
  select,
}: {
  content: ReturnType<typeof describeCell>;
  row: number;
  column: number;
  selected: boolean;
  select: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={t("T-2697", { fila: row + 1, columna: column + 1, contenido: detail })}
      onPress={select}
      style={{
        flex: 1,
        aspectRatio: 1,
        alignItems: "center",
        justifyContent: "center",
        borderRightWidth: divider(column),
        borderBottomWidth: divider(row),
        borderColor: colors.muted,
        backgroundColor: selected ? colors.action : fixed ? colors.panel : colors.surface,
      }}
    >
      <Text
        adjustsFontSizeToFit
        numberOfLines={2}
        style={{
          fontSize: filled ? 21 : 10,
          fontWeight: bold ? "800" : "500",
          color: selected ? colors.onAction : bad ? colors.error : colors.ink,
          textDecorationLine: bad ? "underline" : "none",
        }}
      >
        {text}
      </Text>
    </Pressable>
  );
}

export function SudokuGrid({
  board,
  selected,
  select,
}: {
  board: SudokuBoard;
  selected: number;
  select: (cell: number) => void;
}) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const maxWidth = isTabletDevice ? Math.max(396, Math.min(500, height - 360)) : 500;
  const { play, run } = board;
  const marks = {
    conflicts: sudokuConflicts(play.values),
    mistakes: run.solution ? sudokuMistakes(play.values, run.solution) : new Set<number>(),
  };
  return (
    <View style={[styles.board, { gap: 0, borderWidth: 2, borderColor: colors.action, maxWidth }]}>
      {lines.map((row) => (
        <View key={row} style={{ flexDirection: "row" }}>
          {lines.map((column) => {
            const cell = row * 9 + column;
            return (
              <Cell
                key={cell}
                content={describeCell(board, marks, cell)}
                row={row}
                column={column}
                selected={cell === selected}
                select={() => select(cell)}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
