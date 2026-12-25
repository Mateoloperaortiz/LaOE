import Slider from "@react-native-community/slider";
import { View } from "react-native";
import { COLOR_POINT_THRESHOLDS, COLOR_ROUNDS } from "@/modules/participation/color-engine";
import type { ColorRoundResult, ColorRunView, HslColor } from "@/modules/participation/color-types";
import { COLOR_DENIAL_COPY } from "@/modules/participation/denial-copy";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Label, useColors } from "../theme";
import { prizeLabel } from "./prizeLabel";
import { Button, GameWorkspace, Stage } from "./Stage";
import { type ColorGameState, useColorGame } from "./useColorGame";

const channels = ["h", "s", "l"] as const;
const oneDecimal = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const swatchHeight = isTabletDevice ? { small: 92, full: 235 } : { small: 66, full: 160 };

function Swatch({ color, label, small }: { color: HslColor; label: string; small?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flex: small ? 1 : undefined, gap: 6 }}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={{
          height: small ? swatchHeight.small : swatchHeight.full,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: `hsl(${color.h}, ${color.s}%, ${color.l}%)`,
        }}
      />
      {small && <Label kind="secondary">{label}</Label>}
    </View>
  );
}
function Comparison({ result }: { result: ColorRoundResult }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Swatch small color={result.target} label={t("T-3509")} />
      <Swatch small color={result.answer} label={t("T-3503")} />
    </View>
  );
}

function RunSummary({ run }: { run: ColorRunView }) {
  return (
    <>
      <Label kind="section">{t("T-3514")}</Label>
      <Label>{t("T-3526", { n: oneDecimal.format(run.average ?? 0) })}</Label>
      <Label>
        {run.points > 0 ? t("T-3523", { premio: prizeLabel(run.points) }) : t("T-3548")}
      </Label>
      {run.results.map((result) => (
        <View key={result.round} style={{ gap: 6 }}>
          <Label>
            {t("T-3536", { ronda: result.round, n: oneDecimal.format(result.accuracy) })}
          </Label>
          <Comparison result={result} />
        </View>
      ))}
    </>
  );
}

function PhaseBoard({ game: { phase, answer } }: { game: ColorGameState }) {
  switch (phase.kind) {
    case "ready":
      return (
        <>
          <Label kind="section">{t("T-3496")}</Label>
          <Label>{t("T-3497")}</Label>
        </>
      );
    case "finished":
      return <RunSummary run={phase.run} />;
    case "result":
      return (
        <>
          <Label kind="section">{t("T-3510")}</Label>
          <Label>{t("T-3528", { n: phase.run.round, total: COLOR_ROUNDS })}</Label>
          <Comparison result={phase.last} />
        </>
      );
    case "watch":
      return (
        <>
          <Label kind="section">{t("T-3500")}</Label>
          <Swatch color={phase.target} label={t("T-3499")} />
        </>
      );
    case "mix":
      return (
        <>
          <Label kind="section">{t("T-3505")}</Label>
          <Label>{t("T-3530")}</Label>
          <Swatch color={answer} label={t("T-3503")} />
        </>
      );
  }
}

function Mixer({ game, run }: { game: ColorGameState; run: ColorRunView }) {
  const colors = useColors();
  const { answer, locked } = game;
  const labels = tList("T-3506");
  return (
    <>
      {channels.map((key, i) => (
        <View key={key}>
          <Label>
            {labels[i]} · {answer[key]}
            {key === "h" ? "°" : "%"}
          </Label>
          <Slider
            accessibilityLabel={labels[i]}
            minimumValue={0}
            maximumValue={key === "h" ? 360 : 100}
            step={1}
            value={answer[key]}
            disabled={locked}
            minimumTrackTintColor={colors.action}
            maximumTrackTintColor={colors.line}
            onValueChange={(value) => game.setAnswer({ ...answer, [key]: Math.round(value) })}
          />
        </View>
      ))}
      <Button
        label={t("T-3508")}
        disabled={locked}
        onPress={() => game.act("submit", { runId: run.id, round: run.round, answer })}
      />
    </>
  );
}

function PhaseControls({ game }: { game: ColorGameState }) {
  const { phase, locked, act } = game;
  switch (phase.kind) {
    case "ready":
    case "finished":
      return (
        <Button
          label={t(phase.kind === "ready" ? "T-3498" : "T-3517")}
          disabled={locked}
          onPress={() => act("start", {})}
        />
      );
    case "result":
      return (
        <>
          <Label>{t("T-3511", { n: oneDecimal.format(phase.last.accuracy) })}</Label>
          <Button
            label={t("T-3513")}
            disabled={locked}
            onPress={() => act("next", { runId: phase.run.id })}
          />
        </>
      );
    case "watch":
      return (
        <Label>
          {t("T-3527", { n: game.seconds })} · {t("T-3502")}
        </Label>
      );
    case "mix":
      return <Mixer game={game} run={phase.run} />;
  }
}

export function ColorGame() {
  const game = useColorGame();
  const { day } = game.controller;
  return (
    <Stage title={t("T-3487")} description={t("T-3493")} controller={game.controller}>
      {day && (
        <GameWorkspace
          board={
            <>
              <Label kind="secondary">{t(day.credited ? "T-3524" : "T-3522")}</Label>
              {day.availability !== "AVAILABLE" && (
                <Label>{t(COLOR_DENIAL_COPY[day.availability])}</Label>
              )}
              <PhaseBoard game={game} />
            </>
          }
        >
          <PhaseControls game={game} />
          <Label kind="section">{t("T-3534")}</Label>
          <Label kind="secondary">{tList("T-3535").join("\n")}</Label>
          {COLOR_POINT_THRESHOLDS.map(({ minAverage, points }) => (
            <Label key={minAverage}>
              {t("T-3539", { minimo: minAverage })} · {prizeLabel(points)}
            </Label>
          ))}
        </GameWorkspace>
      )}
    </Stage>
  );
}
