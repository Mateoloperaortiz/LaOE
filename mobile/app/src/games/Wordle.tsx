import { normalizePanalWord } from "@domain/participation/panal-engine";
import { WORDLE_MAX_ATTEMPTS, wordleReward } from "@domain/participation/wordle-rules";
import type { WordleLetterState, WordleResult } from "@domain/participation/wordle-types";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { wordleError } from "./errors";
import {
  Button,
  type GameProps,
  GameWorkspace,
  Input,
  Label,
  reward,
  Stage,
  styles,
  useGame,
} from "./game";

const feedback = {
  correct: { mark: "✓", bg: "#94b6f0", ink: "#001f3e", rank: 3 },
  present: { mark: "↔", bg: "#ffd84b", ink: "#001f3e", rank: 2 },
  absent: { mark: "×", bg: "#001f3e", ink: "#f6f6f6", rank: 1 },
};
const keys = ["QWERTYUIOP", "ASDFGHJKLÑ", "ZXCVBNM"];
const rows = Array.from({ length: WORDLE_MAX_ATTEMPTS }, (_, i) => i);
const columns = [0, 1, 2, 3, 4];

export function Wordle({ onSessionExpired }: GameProps) {
  const c = useGame("wordle", onSessionExpired);
  const colors = useColors();
  const today = c.day;
  const game = today?.game;
  const turn = `${today?.day}:${game?.id}:${game?.attempts.length}`;
  const [entry, setEntry] = useState({ turn: "", word: "" });
  const draft = entry.turn === turn ? entry.word : "";
  const setDraft = (update: string | ((word: string) => string)) => {
    setEntry((previous) => ({
      turn,
      word:
        typeof update === "string" ? update : update(previous.turn === turn ? previous.word : ""),
    }));
  };
  const [correct, present, absent] = tList("T-1240");
  const names = { correct, present, absent };
  const attempts = game?.attempts ?? [];
  const active = today?.availability === "AVAILABLE" && game?.status === "IN_PROGRESS";
  const locked = c.busy || !!c.retry;

  const known = new Map<string, WordleLetterState>();
  for (const attempt of attempts) {
    Array.from(attempt.guess).forEach((letter, i) => {
      const state = attempt.feedback[i];
      const before = known.get(letter);
      if (state && (!before || feedback[state].rank > feedback[before].rank))
        known.set(letter, state);
    });
  }
  function type(value: string) {
    setDraft(
      normalizePanalWord(value)
        .replace(/[^A-ZÑ]/g, "")
        .slice(0, 5),
    );
  }
  function apply(result: WordleResult) {
    if (result.game) {
      const next = result.game;
      c.setDay((previous) => previous && { ...previous, game: next });
    }
    if (!result.ok) c.setMessage(t(wordleError[result.reason]));
    else setDraft("");
  }
  function guess() {
    if (!active || !game || locked) return;
    if (draft.length !== 5) {
      c.setMessage(t("T-1243"));
      return;
    }
    c.send(
      "guess",
      {
        gameId: game.id,
        guess: draft,
        requestId: randomUUID(),
        expectedAttempt: attempts.length + 1,
      },
      apply,
    );
  }
  function cellLabel(letter: string, state?: WordleLetterState) {
    return letter
      ? t("T-1242", { letra: letter, estado: state ? (names[state] ?? "") : t("T-1236") })
      : t("T-1263");
  }
  return (
    <Stage title={t("T-2626")} description={t("T-1233")} controller={c}>
      {today && (
        <GameWorkspace
          keyboard
          board={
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
                    {columns.map((i) => {
                      const state = attempt?.feedback[i];
                      const token = state && feedback[state];
                      return (
                        <View
                          key={i}
                          style={{
                            flex: 1,
                            aspectRatio: 1,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: colors.line,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor:
                              token?.bg ?? (isTabletDevice ? colors.panel : colors.surface),
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 22,
                              fontWeight: "800",
                              color: token?.ink ?? colors.ink,
                            }}
                          >
                            {letters[i]}
                          </Text>
                          {token && (
                            <Text
                              style={{
                                position: "absolute",
                                bottom: 1,
                                right: 4,
                                fontSize: 11,
                                color: token.ink,
                              }}
                            >
                              {token.mark}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                );
              })}
            </View>
          }
        >
          {today.availability !== "AVAILABLE" && (
            <Label>{t(wordleError[today.availability])}</Label>
          )}
          {today.availability === "AVAILABLE" && !game && (
            <Button
              label={t("T-1232")}
              disabled={locked}
              onPress={() => c.send("start", {}, apply)}
            />
          )}
          {game?.status === "WON" && (
            <Label variant="heading">
              {t("T-1245", { n: attempts.length, premio: reward(game.points) })}
            </Label>
          )}
          {game?.status === "LOST" && <Label>{t("T-1246")}</Label>}
          {game?.status === "EXPIRED" && <Label>{t("T-1252")}</Label>}
          {!!game?.answer && <Label>{t("T-1247", { palabra: game.answer })}</Label>}
          {active && (
            <>
              <Label>{t("T-1264", { premio: reward(wordleReward(attempts.length + 1)) })}</Label>
              <Input
                label={t("T-1236")}
                value={draft}
                setValue={type}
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
                  {[...line].map((letter) => {
                    const state = known.get(letter);
                    const token = state && feedback[state];
                    return (
                      <Pressable
                        key={letter}
                        accessibilityRole="button"
                        accessibilityLabel={state ? cellLabel(letter, state) : letter}
                        disabled={locked}
                        onPress={() => setDraft((word) => (word + letter).slice(0, 5))}
                        style={{
                          flex: 1,
                          minHeight: 44,
                          borderRadius: 5,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor:
                            token?.bg ?? (isTabletDevice ? colors.selected : colors.panel),
                        }}
                      >
                        <Text style={{ color: token?.ink ?? colors.ink, fontWeight: "700" }}>
                          {letter}
                        </Text>
                        {token && (
                          <Text style={{ fontSize: 10, color: token.ink }}>{token.mark}</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <View style={styles.row}>
                <Button label={t("T-1237")} disabled={locked} onPress={guess} />
                <Button
                  small
                  label={t("T-1238")}
                  disabled={locked}
                  onPress={() => setDraft((word) => word.slice(0, -1))}
                />
              </View>
            </>
          )}
          {isTabletDevice && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {(["correct", "present", "absent"] as const).map((state) => (
                <View key={state} style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
                  <Text
                    style={{
                      width: 24,
                      lineHeight: 24,
                      textAlign: "center",
                      color: feedback[state].ink,
                      backgroundColor: feedback[state].bg,
                      borderRadius: 5,
                    }}
                  >
                    {feedback[state].mark}
                  </Text>
                  <Label muted>{names[state]}</Label>
                </View>
              ))}
            </View>
          )}
        </GameWorkspace>
      )}
    </Stage>
  );
}
