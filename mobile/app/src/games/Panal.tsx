import { PANAL_DENIAL_COPY } from "@domain/participation/denial-copy";
import {
  panalCheckpoints,
  panalRank,
  reachedPanalCheckpoints,
} from "@domain/participation/panal-engine";
import type { PanalGameView, PanalPuzzleView, TodayPanal } from "@domain/participation/panal-types";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { brand, Label, useColors } from "../theme";
import { Button, type GameProps, GameWorkspace, Input, reward, Stage, styles } from "./game";
import { type PanalGame, usePanal } from "./usePanal";

const positions = [
  [80, 65],
  [80, 2],
  [137, 34],
  [137, 97],
  [80, 129],
  [23, 97],
  [23, 34],
] as const;

function useScale() {
  const { width } = useWindowDimensions();
  return isTabletDevice && width >= 415 ? 1.35 : 1;
}

function Progress({ score, puzzle }: { score: number; puzzle: PanalPuzzleView }) {
  const colors = useColors();
  return (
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
          backgroundColor: brand.orange,
          width: `${Math.min(100, (score / Math.max(1, puzzle.maxScore)) * 100)}%`,
        }}
      />
    </View>
  );
}

function Hexagon({ letter, index, game }: { letter: string; index: number; game: PanalGame }) {
  const colors = useColors();
  const scale = useScale();
  const [left, top] = positions[index];
  const center = index === 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={center ? t("T-2730", { letra: letter }) : letter}
      disabled={!game.active}
      onPress={() => game.add(letter)}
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
          fill={center ? brand.yellow : colors.panel}
          stroke={colors.line}
        />
      </Svg>
      <Text
        style={{
          fontSize: 23 * scale,
          fontWeight: "800",
          color: center ? brand.navy : colors.ink,
        }}
      >
        {letter}
      </Text>
    </Pressable>
  );
}

function Board({ puzzle, game }: { puzzle: PanalPuzzleView; game: PanalGame }) {
  const scale = useScale();
  const played = game.controller.day?.game;
  const score = played?.score ?? 0;
  return (
    <>
      <Label kind="section">
        {t("T-2762", { rango: tList("T-2739")[panalRank(score, puzzle.maxScore)] ?? "" })}
      </Label>
      <Label>
        {t("T-2732", { n: score })} ·{" "}
        {t("T-2733", { n: played?.words.length ?? 0, total: puzzle.totalWords })}
      </Label>
      <Progress score={score} puzzle={puzzle} />
      <View style={{ width: 226 * scale, height: 196 * scale, alignSelf: "center" }}>
        {[puzzle.center, ...game.outer].map((letter, index) => (
          <Hexagon key={letter} letter={letter} index={index} game={game} />
        ))}
      </View>
      <Label style={{ textAlign: "center" }}>{t("T-2760", { letra: puzzle.center })}</Label>
    </>
  );
}

function WordEntry({
  game: { active, draft, write, erase, shuffle, submit },
}: {
  game: PanalGame;
}) {
  return (
    <>
      <Input
        label={t("T-2726")}
        value={draft}
        setValue={write}
        submit={submit}
        disabled={!active}
      />
      <View style={styles.row}>
        <Button label={t("T-2727")} onPress={submit} disabled={!active} />
        <Button small label={t("T-2728")} onPress={erase} disabled={!active} />
        <Button small label={t("T-2729")} onPress={shuffle} disabled={!active} />
      </View>
    </>
  );
}

function Checkpoints({
  played,
  geniusScore,
  game,
}: {
  played: PanalGameView | null;
  geniusScore: number;
  game: PanalGame;
}) {
  const awarded = played?.awardedCheckpoints ?? [];
  const claimable =
    !!played &&
    reachedPanalCheckpoints(played.words.length, played.score, geniusScore).some(
      (checkpoint) => !awarded.includes(checkpoint.id),
    );
  return (
    <View style={{ gap: 6 }}>
      <Label kind="section">{t("T-3000")}</Label>
      {panalCheckpoints(geniusScore).map((item) => (
        <Label key={item.id}>
          {item.words ? t("T-3002", { n: item.words }) : t("T-3003")} · {reward(item.points)}{" "}
          {awarded.includes(item.id) ? "✓" : ""}
        </Label>
      ))}
      <Label>{t("T-3001", { n: played?.points ?? 0 })}</Label>
      {claimable && <Button label={t("T-3012")} disabled={game.locked} onPress={game.start} />}
    </View>
  );
}

function Controls({
  today,
  puzzle,
  game,
}: {
  today: TodayPanal;
  puzzle: PanalPuzzleView;
  game: PanalGame;
}) {
  const played = today.game;
  return (
    <>
      {!played && today.availability === "AVAILABLE" && (
        <Button label={t("T-2725")} disabled={game.locked} onPress={game.start} />
      )}
      {played && (played.complete ? <Label>{t("T-2742")}</Label> : <WordEntry game={game} />)}
      {today.checkpointsEnabled && (
        <Checkpoints played={played} geniusScore={puzzle.geniusScore} game={game} />
      )}
      <Label kind="section">{t("T-2734")}</Label>
      <Label>{played?.words.length ? played.words.join(" · ") : t("T-2735")}</Label>
      <Label kind="section">{t("T-2736")}</Label>
      <Label kind="secondary">{tList("T-2737").join("\n")}</Label>
    </>
  );
}

export function Panal({ onSessionExpired }: GameProps) {
  const game = usePanal(onSessionExpired);
  const today = game.controller.day;
  const puzzle = today?.puzzle;
  return (
    <Stage
      title={t("T-2722")}
      description={t(today?.checkpointsEnabled ? "T-3014" : "T-2724")}
      controller={game.controller}
    >
      {today && today.availability !== "AVAILABLE" && (
        <Label>{t(PANAL_DENIAL_COPY[today.availability])}</Label>
      )}
      {puzzle && (
        <GameWorkspace board={<Board puzzle={puzzle} game={game} />}>
          <Controls today={today} puzzle={puzzle} game={game} />
        </GameWorkspace>
      )}
    </Stage>
  );
}
