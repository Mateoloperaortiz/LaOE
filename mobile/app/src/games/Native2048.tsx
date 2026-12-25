import { game2048Finished } from "@domain/participation/components/game2048-resume";
import {
  applyGame2048Move,
  GAME2048_MAX_MOVES,
  GAME2048_REWARDS,
  GAME2048_RULES_VERSION,
  newGame2048,
  replayGame2048,
} from "@domain/participation/game2048-engine";
import type {
  Game2048Move,
  Game2048Result,
  Game2048RunView,
  Game2048StartedView,
  Game2048StartResult,
  Game2048State,
} from "@domain/participation/game2048-types";
import { randomUUID } from "expo-crypto";
import { useEffect, useState } from "react";
import { PanResponder, Text, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { tilesError } from "./errors";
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

const moves: Game2048Move[] = ["U", "D", "L", "R"];
const arrows = ["↑", "↓", "←", "→"];
const background: Record<number, string> = {
  2: "#d4dff0",
  4: "#b2c6e8",
  8: "#94b6f0",
  16: "#ffe279",
  32: "#ffd84b",
  64: "#eba15e",
  128: "#ff881b",
  256: "#0b3158",
  512: "#001f3e",
  1024: "#212121",
  2048: "#001f3e",
};
type Live = { run: Game2048StartedView; state: Game2048State; moves: string; resuming: boolean };
const blank = Array<number>(16).fill(0);
const indices = [0, 1, 2, 3];

export function Native2048({ onSessionExpired }: GameProps) {
  const c = useGame("2048", onSessionExpired);
  const colors = useColors();
  const [live, setLive] = useState<Live | null>(null);
  const [finishedRun, setDone] = useState<Game2048RunView | null>(null);
  const done = finishedRun?.day === c.day?.day ? finishedRun : null;
  const run = c.day?.open;
  const adopted = live?.run.id;
  const labels = tList("T-2639");
  const locked = c.busy || !!c.retry;
  useEffect(() => {
    if (!run) {
      setLive(null);
      return;
    }
    if (adopted === run.id) return;
    let current = true;
    void readGame("2048", run.id).then((raw) => {
      if (!current || run.rulesVersion !== GAME2048_RULES_VERSION) return;
      const moves = typeof raw === "string" ? raw : "";
      const restored = moves.length <= GAME2048_MAX_MOVES ? replayGame2048(run.seed, moves) : null;
      setLive((previous) =>
        previous?.run.id === run.id
          ? previous
          : {
              run,
              state: restored ?? newGame2048(run.seed),
              moves: restored ? moves : "",
              resuming: true,
            },
      );
    });
    return () => {
      current = false;
    };
  }, [run, adopted]);
  function finish(board: Live) {
    c.send<Game2048Result>(
      "finish",
      { runId: board.run.id, moves: board.moves, requestId: randomUUID() },
      (result) => {
        clearGame("2048");
        setLive(null);
        c.setDay(
          (day) =>
            day && {
              ...day,
              open: null,
              best: result.ok ? Math.max(day.best, result.run.score) : day.best,
              credited: result.ok && result.run.points > 0 ? result.run : day.credited,
            },
        );
        if (result.ok) setDone(result.run);
        else c.setMessage(t(tilesError[result.reason]));
      },
    );
  }
  function begin() {
    c.send<Game2048StartResult>("start", { requestId: randomUUID() }, (result) => {
      if (!result.ok) {
        c.setMessage(t(tilesError[result.reason]));
        return;
      }
      setDone(null);
      c.setDay((day) => day && { ...day, open: result.run });
      if (result.run.rulesVersion === GAME2048_RULES_VERSION) {
        setLive({
          run: result.run,
          state: newGame2048(result.run.seed),
          moves: "",
          resuming: false,
        });
      }
    });
  }
  function move(direction: Game2048Move) {
    if (!live || live.resuming || locked || c.day?.availability !== "AVAILABLE") return;
    const state = applyGame2048Move(live.state, direction);
    if (!state) return;
    const next = { ...live, state, moves: live.moves + direction };
    saveGame("2048", live.run.id, next.moves);
    setLive(next);
    if (game2048Finished(state)) finish(next);
  }
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      !!live && !live.resuming && !locked && Math.max(Math.abs(g.dx), Math.abs(g.dy)) > 8,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, g) => {
      if (Math.max(Math.abs(g.dx), Math.abs(g.dy)) < 24) return;
      move(Math.abs(g.dx) > Math.abs(g.dy) ? (g.dx > 0 ? "R" : "L") : g.dy > 0 ? "D" : "U");
    },
  });
  const moveButton = (d: Game2048Move) => (
    <Button
      key={d}
      label={arrows[moves.indexOf(d)]}
      accessibilityLabel={labels[moves.indexOf(d)]}
      disabled={locked}
      small
      onPress={() => move(d)}
    />
  );
  const board = live?.state.board ?? blank;
  return (
    <Stage controller={c} title={t("T-2630")} description={t("T-2631")}>
      {c.day && (
        <GameWorkspace
          board={
            <>
              <View style={styles.row}>
                <Label variant="heading">
                  {t("T-2640", { puntaje: live?.state.score ?? done?.score ?? 0 })}
                </Label>
                <Label>{t("T-2641", { n: live?.state.maxTile ?? done?.maxTile ?? 0 })}</Label>
              </View>
              <View
                style={[
                  styles.board,
                  { borderRadius: 15, padding: 6, backgroundColor: colors.surface, maxWidth: 405 },
                ]}
                {...gesture.panHandlers}
              >
                {indices.map((row) => (
                  <View key={row} style={styles.gridRow}>
                    {indices.map((col) => {
                      const n = board[row * 4 + col] ?? 0;
                      return (
                        <View
                          key={col}
                          accessible
                          accessibilityLabel={n ? t("T-2637", { n }) : t("T-2636")}
                          style={{
                            aspectRatio: 1,
                            flex: 1,
                            borderRadius: 9,
                            backgroundColor: n ? (background[n] ?? "#001f3e") : colors.panel,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            adjustsFontSizeToFit
                            numberOfLines={1}
                            style={{
                              fontSize: 26,
                              fontWeight: "800",
                              color: n >= 256 ? "#f6f6f6" : "#001f3e",
                            }}
                          >
                            {n || ""}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            </>
          }
        >
          {c.day.availability !== "AVAILABLE" ? (
            <Label>{t(tilesError[c.day.availability])}</Label>
          ) : run && run.rulesVersion !== GAME2048_RULES_VERSION ? (
            <Label>{t("T-2660")}</Label>
          ) : !live && !run ? (
            <Button label={t("T-2633")} onPress={begin} disabled={locked} />
          ) : (
            live &&
            (live.resuming ? (
              <>
                <Label>{t("T-2646")}</Label>
                <View style={styles.row}>
                  <Button
                    label={t("T-2647")}
                    disabled={locked}
                    onPress={() => {
                      setLive({ ...live, resuming: false });
                      if (game2048Finished(live.state)) finish(live);
                    }}
                  />
                  <Button
                    small
                    label={t("T-2648")}
                    disabled={locked}
                    onPress={() => finish(live)}
                  />
                </View>
              </>
            ) : isTabletDevice ? (
              <View style={{ width: "100%", maxWidth: 234, alignSelf: "center", gap: 6 }}>
                <View style={{ alignSelf: "center", width: "32%" }}>{moveButton("U")}</View>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {(["L", "D", "R"] as const).map((d) => (
                    <View key={d} style={{ flex: 1 }}>
                      {moveButton(d)}
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View style={[styles.row, { justifyContent: "center" }]}>
                {moves.map(moveButton)}
              </View>
            ))
          )}
          {done && (
            <Label>
              {done.points > 0
                ? t("T-2651", { premio: reward(done.points) })
                : t(c.day.credited ? "T-2653" : "T-2652")}
            </Label>
          )}
          {c.day.best > 0 && <Label>{t("T-2664", { puntaje: c.day.best })}</Label>}
          <Label variant="heading">{t("T-2649")}</Label>
          <Label muted>{t(isTabletDevice ? "T-5296" : "T-2632")}</Label>
          {GAME2048_REWARDS.map(([score, points]) => (
            <Label key={score}>
              {t("T-2640", { puntaje: score })} · {reward(points)}
            </Label>
          ))}
        </GameWorkspace>
      )}
    </Stage>
  );
}
