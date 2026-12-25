import { PanResponder, Text, View } from "react-native";
import { GAME2048_DENIAL_COPY } from "@/modules/participation/denial-copy";
import { GAME2048_REWARDS, GAME2048_RULES_VERSION } from "@/modules/participation/game2048-engine";
import type { Game2048Move, TodayGame2048 } from "@/modules/participation/game2048-types";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { brand, Label, useColors } from "../theme";
import { prizeLabel } from "./prizeLabel";
import { Button, GameWorkspace, Stage, styles } from "./Stage";
import { type Game2048Play, type LiveTiles, useGame2048 } from "./useGame2048";

const moves: Game2048Move[] = ["U", "D", "L", "R"];
const arrows = ["↑", "↓", "←", "→"];
const background: Record<number, string> = {
  2: brand.sky,
  4: brand.blueSoft,
  8: brand.blue,
  16: brand.yellowSoft,
  32: brand.yellow,
  64: brand.orangeSoft,
  128: brand.orange,
  256: "#0b3158",
  512: brand.navy,
  1024: "#212121",
  2048: brand.navy,
};
const blank = new Array<number>(16).fill(0);
const indices = [0, 1, 2, 3];

function Tile({ n }: { n: number }) {
  const colors = useColors();
  return (
    <View
      accessible
      accessibilityLabel={n ? t("T-2637", { n }) : t("T-2636")}
      style={{
        aspectRatio: 1,
        flex: 1,
        borderRadius: 9,
        backgroundColor: n ? (background[n] ?? brand.navy) : colors.panel,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ fontSize: 26, fontWeight: "800", color: n >= 256 ? brand.paper : brand.navy }}
      >
        {n || ""}
      </Text>
    </View>
  );
}

function Tiles({ game: { live, playing, move } }: { game: Game2048Play }) {
  const colors = useColors();
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => playing && Math.max(Math.abs(g.dx), Math.abs(g.dy)) > 8,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, { dx, dy }) => {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      const horizontal = Math.abs(dx) > Math.abs(dy);
      if (horizontal) move(dx > 0 ? "R" : "L");
      else move(dy > 0 ? "D" : "U");
    },
  });
  const board = live?.state.board ?? blank;
  return (
    <View
      style={[
        styles.board,
        { borderRadius: 15, padding: 6, backgroundColor: colors.surface, maxWidth: 405 },
      ]}
      {...gesture.panHandlers}
    >
      {indices.map((row) => (
        <View key={row} style={styles.gridRow}>
          {indices.map((column) => (
            <Tile key={column} n={board[row * 4 + column]} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Score({ game: { live, done } }: { game: Game2048Play }) {
  const { score, maxTile } = live?.state ?? done ?? { score: 0, maxTile: 0 };
  return (
    <View style={styles.row}>
      <Label kind="section">{t("T-2640", { puntaje: score })}</Label>
      <Label>{t("T-2641", { n: maxTile })}</Label>
    </View>
  );
}

function MovePad({ game: { locked, move } }: { game: Game2048Play }) {
  const labels = tList("T-2639");
  const moveButton = (direction: Game2048Move) => {
    const i = moves.indexOf(direction);
    return (
      <Button
        key={direction}
        label={arrows[i]}
        accessibilityLabel={labels[i]}
        disabled={locked}
        small
        onPress={() => move(direction)}
      />
    );
  };
  if (!isTabletDevice)
    return <View style={[styles.row, { justifyContent: "center" }]}>{moves.map(moveButton)}</View>;
  return (
    <View style={{ width: "100%", maxWidth: 234, alignSelf: "center", gap: 6 }}>
      <View style={{ alignSelf: "center", width: "32%" }}>{moveButton("U")}</View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {(["L", "D", "R"] as const).map((direction) => (
          <View key={direction} style={{ flex: 1 }}>
            {moveButton(direction)}
          </View>
        ))}
      </View>
    </View>
  );
}

function Resume({ game, live }: { game: Game2048Play; live: LiveTiles }) {
  return (
    <>
      <Label>{t("T-2646")}</Label>
      <View style={styles.row}>
        <Button label={t("T-2647")} disabled={game.locked} onPress={game.resume} />
        <Button
          small
          label={t("T-2648")}
          disabled={game.locked}
          onPress={() => game.finish(live)}
        />
      </View>
    </>
  );
}

function Controls({ game, day }: { game: Game2048Play; day: TodayGame2048 }) {
  const { live, run } = game;
  if (day.availability !== "AVAILABLE")
    return <Label>{t(GAME2048_DENIAL_COPY[day.availability])}</Label>;
  if (run && run.rulesVersion !== GAME2048_RULES_VERSION) return <Label>{t("T-2660")}</Label>;
  if (live) return live.resuming ? <Resume game={game} live={live} /> : <MovePad game={game} />;
  if (run) return null;
  return <Button label={t("T-2633")} onPress={game.begin} disabled={game.locked} />;
}

function Prizes({ game: { done }, day }: { game: Game2048Play; day: TodayGame2048 }) {
  return (
    <>
      {done && (
        <Label>
          {done.points > 0
            ? t("T-2651", { premio: prizeLabel(done.points) })
            : t(day.credited ? "T-2653" : "T-2652")}
        </Label>
      )}
      {day.best > 0 && <Label>{t("T-2664", { puntaje: day.best })}</Label>}
      <Label kind="section">{t("T-2649")}</Label>
      <Label kind="secondary">{t(isTabletDevice ? "T-5296" : "T-2632")}</Label>
      {GAME2048_REWARDS.map(([score, points]) => (
        <Label key={score}>
          {t("T-2640", { puntaje: score })} · {prizeLabel(points)}
        </Label>
      ))}
    </>
  );
}

export function Game2048() {
  const game = useGame2048();
  const { day } = game.controller;
  return (
    <Stage controller={game.controller} title={t("T-2630")} description={t("T-2631")}>
      {day && (
        <GameWorkspace
          board={
            <>
              <Score game={game} />
              <Tiles game={game} />
            </>
          }
        >
          <Controls game={game} day={day} />
          <Prizes game={game} day={day} />
        </GameWorkspace>
      )}
    </Stage>
  );
}
