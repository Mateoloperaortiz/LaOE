import { WORDLE_MAX_ATTEMPTS, wordleReward } from "@domain/participation/wordle-rules";
import type {
  TodayWordle,
  WordleGameView,
  WordleLetterState,
} from "@domain/participation/wordle-types";
import { Pressable, Text, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { brand, Label, useColors } from "../theme";
import { wordleError } from "./errors";
import { Button, type GameProps, GameWorkspace, Input, reward, Stage, styles } from "./game";
import { useWordle, type WordleGame } from "./useWordle";

const stateStyles = {
  correct: { mark: "✓", bg: brand.blue, ink: brand.navy, rank: 3 },
  present: { mark: "↔", bg: brand.yellow, ink: brand.navy, rank: 2 },
  absent: { mark: "×", bg: brand.navy, ink: brand.paper, rank: 1 },
};
const keys = ["QWERTYUIOP", "ASDFGHJKLÑ", "ZXCVBNM"];
const rows = Array.from({ length: WORDLE_MAX_ATTEMPTS }, (_, i) => i);
const columns = [0, 1, 2, 3, 4];

const states = ["correct", "present", "absent"] as const;
const stateName = (state: WordleLetterState) => tList("T-1240")[states.indexOf(state)] ?? "";

function cellLabel(letter: string, state?: WordleLetterState) {
  if (!letter) return t("T-1263");
  return t("T-1242", { letra: letter, estado: state ? stateName(state) : t("T-1236") });
}

/** El mejor estado que ha mostrado cada letra. */
function knownLetters(attempts: WordleGameView["attempts"]) {
  const known = new Map<string, WordleLetterState>();
  for (const attempt of attempts)
    Array.from(attempt.guess).forEach((letter, i) => {
      const state = attempt.feedback[i];
      const before = known.get(letter);
      if (state && (!before || stateStyles[state].rank > stateStyles[before].rank))
        known.set(letter, state);
    });
  return known;
}

function Tile({ letter, state }: { letter: string | undefined; state?: WordleLetterState }) {
  const colors = useColors();
  const token = state && stateStyles[state];
  return (
    <View
      style={{
        flex: 1,
        aspectRatio: 1,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: token?.bg ?? (isTabletDevice ? colors.panel : colors.surface),
      }}
    >
      <Text style={{ fontSize: 22, fontWeight: "800", color: token?.ink ?? colors.ink }}>
        {letter}
      </Text>
      {token && (
        <Text style={{ position: "absolute", bottom: 1, right: 4, fontSize: 11, color: token.ink }}>
          {token.mark}
        </Text>
      )}
    </View>
  );
}

function Attempts({ game: { attempts, active, draft } }: { game: WordleGame }) {
  return (
    <View style={[styles.board, { maxWidth: 325 }]}>
      {rows.map((row) => {
        const attempt = attempts[row];
        const letters = attempt?.guess ?? (row === attempts.length && active ? draft : "");
        return (
          <View
            key={row}
            style={styles.gridRow}
            accessible
            accessibilityLabel={[
              t("T-1241", { n: row + 1 }),
              ...columns.map((i) => cellLabel(letters[i] ?? "", attempt?.feedback[i])),
            ].join(". ")}
          >
            {columns.map((i) => (
              <Tile key={i} letter={letters[i]} state={attempt?.feedback[i]} />
            ))}
          </View>
        );
      })}
    </View>
  );
}

function Key({
  letter,
  state,
  game: { locked, add },
}: {
  letter: string;
  state?: WordleLetterState;
  game: WordleGame;
}) {
  const colors = useColors();
  const token = state && stateStyles[state];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={state ? cellLabel(letter, state) : letter}
      disabled={locked}
      onPress={() => add(letter)}
      style={{
        flex: 1,
        minHeight: 44,
        borderRadius: 5,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: token?.bg ?? (isTabletDevice ? colors.selected : colors.panel),
      }}
    >
      <Text style={{ color: token?.ink ?? colors.ink, fontWeight: "700" }}>{letter}</Text>
      {token && <Text style={{ fontSize: 10, color: token.ink }}>{token.mark}</Text>}
    </Pressable>
  );
}

function Guess({ game }: { game: WordleGame }) {
  const { attempts, locked, guess } = game;
  const known = knownLetters(attempts);
  return (
    <>
      <Label>{t("T-1264", { premio: reward(wordleReward(attempts.length + 1)) })}</Label>
      <Input
        label={t("T-1236")}
        value={game.draft}
        setValue={game.write}
        submit={guess}
        disabled={locked}
      />
      {keys.map((line) => (
        <View
          key={line}
          style={{
            flexDirection: "row",
            gap: 2,
            alignSelf: "center",
            width: "100%",
            maxWidth: 470,
          }}
        >
          {[...line].map((letter) => (
            <Key key={letter} letter={letter} state={known.get(letter)} game={game} />
          ))}
        </View>
      ))}
      <View style={styles.row}>
        <Button label={t("T-1237")} disabled={locked} onPress={guess} />
        <Button small label={t("T-1238")} disabled={locked} onPress={game.erase} />
      </View>
    </>
  );
}

function Outcome({ game: { status, attempts, points, answer } }: { game: WordleGameView }) {
  return (
    <>
      {status === "WON" && (
        <Label kind="section">{t("T-1245", { n: attempts.length, premio: reward(points) })}</Label>
      )}
      {status === "LOST" && <Label>{t("T-1246")}</Label>}
      {status === "EXPIRED" && <Label>{t("T-1252")}</Label>}
      {!!answer && <Label>{t("T-1247", { palabra: answer })}</Label>}
    </>
  );
}

function Legend() {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {states.map((state) => (
        <View key={state} style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
          <Text
            style={{
              width: 24,
              lineHeight: 24,
              textAlign: "center",
              color: stateStyles[state].ink,
              backgroundColor: stateStyles[state].bg,
              borderRadius: 5,
            }}
          >
            {stateStyles[state].mark}
          </Text>
          <Label kind="secondary">{stateName(state)}</Label>
        </View>
      ))}
    </View>
  );
}

function Today({ game, today }: { game: WordleGame; today: TodayWordle }) {
  return (
    <GameWorkspace keyboard board={<Attempts game={game} />}>
      {today.availability !== "AVAILABLE" ? (
        <Label>{t(wordleError[today.availability])}</Label>
      ) : (
        !today.game && <Button label={t("T-1232")} disabled={game.locked} onPress={game.start} />
      )}
      {today.game && <Outcome game={today.game} />}
      {game.active && <Guess game={game} />}
      {isTabletDevice && <Legend />}
    </GameWorkspace>
  );
}

export function Wordle({ onSessionExpired }: GameProps) {
  const game = useWordle(onSessionExpired);
  const today = game.controller.day;
  return (
    <Stage title={t("T-2626")} description={t("T-1233")} controller={game.controller}>
      {today && <Today game={game} today={today} />}
    </Stage>
  );
}
