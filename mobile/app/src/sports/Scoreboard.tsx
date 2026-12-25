import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { SportMatch } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";
import { brand, Label, useColors } from "../theme";
import { matchTeams, setsOf, sides } from "./match";
import type { SportsFeed } from "./useSportsFeed";

const statusIndex = { scheduled: 0, live: 1, final: 2 };
/** Los tonos de lo que va sobre el tablero, que es azul en los dos temas. */
const onBoard = { ink: "#ffffff", muted: "#dbe5f0", accent: "#ffae62" };

function Board({ padding, gap, children }: { padding: number; gap: number; children: ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: brand.navy,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: c.dark ? c.line : brand.navy,
        padding,
        gap,
      }}
    >
      {children}
    </View>
  );
}

function PointButton({
  team,
  disabled,
  onPress,
}: {
  team: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tList("T-5229")[6].replace("{equipo}", team)}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: "#e6edf8",
        opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
      })}
    >
      <Label color={brand.navy} kind="section" accessibilityRole="text">
        {t("T-5284")}
      </Label>
    </Pressable>
  );
}

function UndoPoint({ match, feed }: { match: SportMatch; feed: SportsFeed }) {
  const side = match.lastPointSide;
  const disabled = feed.busy || !side;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => void feed.send("undo-point", match)}
      style={({ pressed }) => ({
        borderTopWidth: 1,
        borderColor: "#38536f",
        minHeight: 48,
        paddingTop: 8,
        justifyContent: "center",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Label kind="card" color={side ? onBoard.ink : "#a7b7c8"}>
        {side ? t("T-5283", { equipo: matchTeams(match)[side] }) : t("T-5285")}
      </Label>
    </Pressable>
  );
}

function setsLine({ score, status }: SportMatch) {
  const labels = tList("T-5229");
  if (status === "final") return labels[3];
  if (status !== "live" || !score) return null;
  const sets = { local: score.homeSets ?? 0, visitante: score.awaySets ?? 0 };
  return [labels[4], t("T-5233", sets)].join(" · ");
}

export function TabletScoreboard({
  match,
  feed,
  wide,
}: {
  match: SportMatch;
  feed: SportsFeed;
  wide: boolean;
}) {
  const [, , points, sets, currentSet] = tList("T-5229");
  const teams = matchTeams(match);
  const { score, status } = match;
  const live = status === "live";
  const bySets = match.scoreMode === "sets";
  const unit = bySets ? (live ? currentSet : sets) : points;
  const detail = bySets && setsLine(match);
  const canScore = !!score && live && match.mine && match.canReport && !feed.editor;
  return (
    <Board padding={wide ? 28 : 20} gap={16}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {live && (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: onBoard.accent }} />
        )}
        <Label kind="card" color={onBoard.accent}>
          {[tList("T-5231")[statusIndex[status]], score?.period].filter(Boolean).join(" · ")}
        </Label>
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {sides.map((side) => (
            <Label key={side} color={onBoard.muted} kind="card" style={{ flex: 1 }}>
              {teams[side]}
            </Label>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {sides.map((side) => {
            const value = score?.[bySets && status === "final" ? setsOf[side] : side] ?? "–";
            return (
              <View key={side} style={{ flex: 1, gap: 8 }}>
                <Label
                  accessibilityLabel={[teams[side], value, unit].join(", ")}
                  color={onBoard.ink}
                  style={{
                    fontFamily: "SofiaNumeral",
                    fontSize: wide ? 68 : 52,
                    lineHeight: wide ? 76 : 62,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {value}
                </Label>
                {canScore && (
                  <PointButton
                    team={teams[side]}
                    disabled={feed.busy || score[side] >= 999}
                    onPress={() => void feed.send(`point-${side}`, match)}
                  />
                )}
              </View>
            );
          })}
        </View>
      </View>
      {detail && (
        <Label kind="secondary" color={onBoard.muted}>
          {detail}
        </Label>
      )}
      {canScore && <UndoPoint match={match} feed={feed} />}
    </Board>
  );
}

export function PhoneScoreboard({ match }: { match: SportMatch }) {
  const { score } = match;
  if (!score) return null;
  const teams = matchTeams(match);
  const live = match.status === "live";
  const bySets = match.scoreMode === "sets";
  return (
    <Board padding={20} gap={12}>
      <Label kind="label" color={onBoard.accent}>
        {[tList("T-5231")[live ? 1 : 2], bySets && tList("T-5229")[3], score.period]
          .filter(Boolean)
          .join(" · ")}
      </Label>
      <View style={{ flexDirection: "row", gap: 16 }}>
        {sides.map((side) => (
          <View key={side} style={{ flex: 1 }}>
            <Label color={onBoard.ink} kind="card">
              {teams[side]}
            </Label>
            <Label
              color={onBoard.ink}
              style={{ fontFamily: "SofiaNumeral", fontSize: 52, lineHeight: 60 }}
            >
              {score[bySets ? setsOf[side] : side] ?? "–"}
            </Label>
          </View>
        ))}
      </View>
      {bySets && live && (
        <Label color={onBoard.ink}>
          {t("T-5234", { local: score.home, visitante: score.away })}
        </Label>
      )}
    </Board>
  );
}
