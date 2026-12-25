import {
  isPanalPangram,
  normalizePanalWord,
  panalCheckpoints,
  panalRank,
  panalWordError,
  panalWordScore,
  reachedPanalCheckpoints,
} from "@domain/participation/panal-engine";
import type { PanalResult } from "@domain/participation/panal-types";
import { useEffect, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { panalError } from "./errors";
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

const positions = [
  [80, 65],
  [80, 2],
  [137, 34],
  [137, 97],
  [80, 129],
  [23, 97],
  [23, 34],
] as const;
function arrange(letters: string, center: string) {
  return Array.from(letters).filter((letter) => letter !== center);
}

export function Panal({ onSessionExpired }: GameProps) {
  const c = useGame("panal", onSessionExpired);
  const colors = useColors();
  const { width } = useWindowDimensions();
  const scale = isTabletDevice && width >= 415 ? 1.35 : 1;
  const today = c.day;
  const game = today?.game;
  const puzzle = today?.puzzle;
  const [draft, setDraft] = useState("");
  const [outer, setOuter] = useState<string[]>([]);
  useEffect(() => {
    setOuter(arrange(puzzle?.letters ?? "", puzzle?.center ?? ""));
    setDraft("");
  }, [puzzle?.letters, puzzle?.center]);
  const locked = c.busy || !!c.retry;
  const active = !!game && !game.complete && today?.availability === "AVAILABLE" && !locked;
  function apply(result: PanalResult, word?: string) {
    if (result.game) {
      const next = result.game;
      c.setDay((previous) => previous && { ...previous, game: next });
    }
    if (!result.ok) {
      c.setMessage(t(panalError[result.reason]));
      return;
    }
    setDraft("");
    const gained = result.game.points - (game?.points ?? 0);
    const gain = gained > 0 ? t("T-3009", { premio: reward(gained) }) : "";
    const confirmation = word
      ? result.added
        ? t(isPanalPangram(word) ? "T-2744" : "T-2743", { palabra: word, n: panalWordScore(word) })
        : t("T-2745")
      : "";
    c.setMessage([confirmation, gain].filter(Boolean).join(" "));
  }
  function submit() {
    if (!game || !puzzle || !active) return;
    const word = normalizePanalWord(draft);
    const error = panalWordError(word, puzzle.letters, puzzle.center);
    if (error) {
      c.setMessage(t(panalError[error]));
      return;
    }
    if (game.words.includes(word)) {
      c.setMessage(t("T-2745"));
      return;
    }
    c.send<PanalResult>("word", { gameId: game.id, word }, (result) => apply(result, word));
  }
  function shuffle() {
    const next = [...outer];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.join("") === outer.join("") && next.length) next.push(...next.splice(0, 1));
    setOuter(next);
  }
  const score = game?.score ?? 0;
  const words = game?.words ?? [];
  return (
    <Stage
      title={t("T-2722")}
      description={t(today?.checkpointsEnabled ? "T-3014" : "T-2724")}
      controller={c}
    >
      {today && today.availability !== "AVAILABLE" && (
        <Label>{t(panalError[today.availability])}</Label>
      )}
      {puzzle && (
        <GameWorkspace
          board={
            <>
              <Label variant="heading">
                {t("T-2762", { rango: tList("T-2739")[panalRank(score, puzzle.maxScore)] ?? "" })}
              </Label>
              <Label>
                {t("T-2732", { n: score })} ·{" "}
                {t("T-2733", { n: words.length, total: puzzle.totalWords })}
              </Label>
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: puzzle.maxScore, now: score }}
                style={{
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: colors.panel,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    height: "100%",
                    backgroundColor: colors.orange,
                    width: `${Math.min(100, (score / Math.max(1, puzzle.maxScore)) * 100)}%`,
                  }}
                />
              </View>
              <View style={{ width: 226 * scale, height: 196 * scale, alignSelf: "center" }}>
                {[puzzle.center, ...outer].map((letter, index) => {
                  const [left, top] = positions[index];
                  return (
                    <Pressable
                      key={letter}
                      accessibilityRole="button"
                      accessibilityLabel={index === 0 ? t("T-2730", { letra: letter }) : letter}
                      disabled={!active}
                      onPress={() => setDraft((value) => (value + letter).slice(0, 32))}
                      style={{
                        position: "absolute",
                        top: top * scale,
                        left: left * scale,
                        width: 68 * scale,
                        height: 62 * scale,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Svg
                        viewBox="0 0 68 62"
                        width={68 * scale}
                        height={62 * scale}
                        style={{ position: "absolute" }}
                      >
                        <Polygon
                          points="17,1 51,1 67,31 51,61 17,61 1,31"
                          fill={index === 0 ? "#ffd84b" : colors.panel}
                          stroke={colors.line}
                        />
                      </Svg>
                      <Text
                        style={{
                          fontSize: 23 * scale,
                          fontWeight: "800",
                          color: index === 0 ? "#001f3e" : colors.ink,
                        }}
                      >
                        {letter}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Label style={{ textAlign: "center" }}>{t("T-2760", { letra: puzzle.center })}</Label>
            </>
          }
        >
          {!game && today?.availability === "AVAILABLE" && (
            <Button
              label={t("T-2725")}
              disabled={locked}
              onPress={() => c.send("start", { day: today.day }, apply)}
            />
          )}
          {game && !game.complete && (
            <>
              <Input
                label={t("T-2726")}
                value={draft}
                setValue={(value) => setDraft(normalizePanalWord(value).slice(0, 32))}
                submit={submit}
                disabled={!active}
              />
              <View style={styles.row}>
                <Button label={t("T-2727")} onPress={submit} disabled={!active} />
                <Button
                  small
                  label={t("T-2728")}
                  onPress={() => setDraft(draft.slice(0, -1))}
                  disabled={!active}
                />
                <Button small label={t("T-2729")} onPress={shuffle} disabled={!active} />
              </View>
            </>
          )}
          {game?.complete && <Label>{t("T-2742")}</Label>}
          {today?.checkpointsEnabled && (
            <View style={{ gap: 6 }}>
              <Label variant="heading">{t("T-3000")}</Label>
              {panalCheckpoints(puzzle.geniusScore).map((item) => (
                <Label key={item.id}>
                  {item.words ? t("T-3002", { n: item.words }) : t("T-3003")} ·{" "}
                  {reward(item.points)} {game?.awardedCheckpoints.includes(item.id) ? "✓" : ""}
                </Label>
              ))}
              <Label>{t("T-3001", { n: game?.points ?? 0 })}</Label>
              {game &&
                reachedPanalCheckpoints(words.length, score, puzzle.geniusScore).some(
                  (cp) => !game.awardedCheckpoints.includes(cp.id),
                ) && (
                  <Button
                    label={t("T-3012")}
                    disabled={locked}
                    onPress={() => c.send("start", { day: today.day }, apply)}
                  />
                )}
            </View>
          )}
          <Label variant="heading">{t("T-2734")}</Label>
          <Label>{words.length ? words.join(" · ") : t("T-2735")}</Label>
          <Label variant="heading">{t("T-2736")}</Label>
          <Label muted>{tList("T-2737").join("\n")}</Label>
        </GameWorkspace>
      )}
    </Stage>
  );
}
