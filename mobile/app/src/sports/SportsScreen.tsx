import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import type { SportMatch, SportScore } from "../../../../src/shared/sport-match";
import { ApiError, request } from "../api";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { desktopPageWidth, isTabletWindow } from "../tabletLayout";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { sportsEndpoint } from "./feed";
import { ScoreEditor } from "./ScoreEditor";
import { prepareMatchFollow } from "./surfaces";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const group = (m: SportMatch) =>
  m.status === "live" ? 0 : m.status === "final" ? 2 : Date.parse(m.startsAt) > Date.now() ? 1 : 3;
const groupRank = [0, 1, 3, 2];
const messageOf = (e: unknown) => (e instanceof Error ? e.message : t("T-033"));

function TabletScoreboard({
  match,
  busy,
  editing,
  wide,
  send,
}: {
  match: SportMatch;
  busy: boolean;
  editing: boolean;
  wide: boolean;
  send: (action: string, match: SportMatch) => void;
}) {
  const c = useColors();
  const labels = tList("T-5229");
  const teams = { home: labels[0], away: match.opponent || labels[1] };
  const { score, status } = match;
  const sets = match.scoreMode === "sets";
  const showControls = !!score && status === "live" && match.mine && match.canReport && !editing;
  const lastSide = match.lastPointSide;
  const statusLabel = tList("T-5231")[status === "scheduled" ? 0 : status === "live" ? 1 : 2];
  const unit = sets ? labels[status === "live" ? 4 : 3] : labels[2];
  return (
    <View
      style={{
        backgroundColor: "#001f3e",
        borderRadius: 20,
        borderWidth: 1,
        borderColor: c.dark ? c.line : "#001f3e",
        padding: wide ? 28 : 20,
        gap: 16,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {status === "live" && (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#ffae62" }} />
        )}
        <Label kind="card" color="#ffae62">
          {[statusLabel, score?.period].filter(Boolean).join(" · ")}
        </Label>
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {(["home", "away"] as const).map((side) => (
            <Label key={side} color="#dbe5f0" kind="card" style={{ flex: 1 }}>
              {teams[side]}
            </Label>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {(["home", "away"] as const).map((side) => {
            const value =
              sets && status === "final"
                ? side === "home"
                  ? score?.homeSets
                  : score?.awaySets
                : score?.[side];
            const disabled = busy || (score?.[side] ?? 0) >= 999;
            return (
              <View key={side} style={{ flex: 1, gap: 8 }}>
                <Label
                  accessibilityLabel={[teams[side], value ?? "–", unit].join(", ")}
                  color="#ffffff"
                  style={{
                    fontFamily: "SofiaNumeral",
                    fontSize: wide ? 68 : 52,
                    lineHeight: wide ? 76 : 62,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {value ?? "–"}
                </Label>
                {showControls && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={labels[6].replace("{equipo}", teams[side])}
                    accessibilityState={{ disabled }}
                    disabled={disabled}
                    onPress={() => send(side === "home" ? "point-home" : "point-away", match)}
                    style={({ pressed }) => ({
                      minHeight: 48,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 12,
                      backgroundColor: "#e6edf8",
                      opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
                    })}
                  >
                    <Label color="#001f3e" kind="section" accessibilityRole="text">
                      {t("T-5284")}
                    </Label>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      </View>
      {sets && status === "live" && score && (
        <Label kind="secondary" color="#dbe5f0">
          {[unit, t("T-5233", { local: score.homeSets ?? 0, visitante: score.awaySets ?? 0 })].join(
            " · ",
          )}
        </Label>
      )}
      {sets && status === "final" && (
        <Label kind="secondary" color="#dbe5f0">
          {unit}
        </Label>
      )}
      {showControls && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !lastSide }}
          disabled={busy || !lastSide}
          onPress={() => send("undo-point", match)}
          style={({ pressed }) => ({
            borderTopWidth: 1,
            borderColor: "#38536f",
            minHeight: 48,
            paddingTop: 8,
            justifyContent: "center",
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <Label kind="card" color={lastSide ? "#ffffff" : "#a7b7c8"}>
            {lastSide ? t("T-5283", { equipo: teams[lastSide] }) : t("T-5285")}
          </Label>
        </Pressable>
      )}
    </View>
  );
}

function PhoneScoreboard({ match }: { match: SportMatch }) {
  const c = useColors();
  const [oe, rival, , setsLabel] = tList("T-5229");
  const { score } = match;
  if (!score) return null;
  const sets = match.scoreMode === "sets";
  return (
    <View
      style={{
        backgroundColor: "#001f3e",
        padding: 20,
        borderRadius: 20,
        gap: 12,
        borderWidth: 1,
        borderColor: c.dark ? c.line : "#001f3e",
      }}
    >
      <Label kind="label" color="#ffae62">
        {[tList("T-5231")[match.status === "live" ? 1 : 2], sets && setsLabel, score.period]
          .filter(Boolean)
          .join(" · ")}
      </Label>
      <View style={{ flexDirection: "row", gap: 16 }}>
        {[
          { side: "home", team: oe, value: sets ? score.homeSets : score.home },
          {
            side: "away",
            team: match.opponent || rival,
            value: sets ? score.awaySets : score.away,
          },
        ].map(({ side, team, value }) => (
          <View key={side} style={{ flex: 1 }}>
            <Label color="#ffffff" kind="card">
              {team}
            </Label>
            <Label
              color="#ffffff"
              style={{ fontFamily: "SofiaNumeral", fontSize: 52, lineHeight: 60 }}
            >
              {value ?? "–"}
            </Label>
          </View>
        ))}
      </View>
      {sets && match.status === "live" && (
        <Label color="#ffffff">{t("T-5234", { local: score.home, visitante: score.away })}</Label>
      )}
    </View>
  );
}

function TabletFixture({
  match,
  wide,
  open,
}: {
  match: SportMatch;
  wide: boolean;
  open: (p: string) => void;
}) {
  const c = useColors();
  const score = match.score;
  const tally =
    score &&
    (match.scoreMode === "sets"
      ? t("T-5233", { local: score.homeSets ?? 0, visitante: score.awaySets ?? 0 })
      : `${score.home} – ${score.away}`);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(`/app/deportes/${match.id}`)}
      style={({ pressed }) => ({
        borderTopWidth: 1,
        borderColor: c.line,
        paddingVertical: 14,
        paddingHorizontal: 4,
        flexDirection: "row",
        gap: 14,
        alignItems: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {wide && (
        <View style={{ width: 175, gap: 4 }}>
          <Label kind="label" color={c.muted}>
            {match.sport}
          </Label>
          <Label kind="secondary">{dateTime(match.startsAt)}</Label>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {!wide && (
          <Label kind="label" color={c.muted}>
            {[match.sport, dateTime(match.startsAt)].filter(Boolean).join(" · ")}
          </Label>
        )}
        <Label kind="card">{match.title}</Label>
        <Label kind="secondary">
          {[match.opponent, match.location].filter(Boolean).join(" · ")}
        </Label>
      </View>
      {tally && (
        <Label
          kind="card"
          style={{ flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] }}
        >
          {tally}
        </Label>
      )}
    </Pressable>
  );
}

function MatchList({
  matches,
  wide,
  open,
}: {
  matches: SportMatch[];
  wide: boolean;
  open: (p: string) => void;
}) {
  const c = useColors();
  const labels = tList("T-5226");
  return (
    <>
      <Label kind="title">{t("T-5225")}</Label>
      {!matches.length && <Label kind="secondary">{labels[4]}</Label>}
      {groupRank.map((section) => {
        const items = matches
          .filter((m) => group(m) === section)
          .sort(
            (a, b) => (Date.parse(a.startsAt) - Date.parse(b.startsAt)) * (section === 1 ? 1 : -1),
          );
        return (
          items.length > 0 && (
            <Card key={section}>
              <Label kind="section">
                {isTabletDevice ? `${labels[section]} (${items.length})` : labels[section]}
              </Label>
              {items.map((m) =>
                isTabletDevice ? (
                  <TabletFixture key={m.id} match={m} wide={wide} open={open} />
                ) : (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    onPress={() => open(`/app/deportes/${m.id}`)}
                    style={({ pressed }) => ({
                      minHeight: 56,
                      gap: 2,
                      paddingVertical: 8,
                      opacity: pressed ? 0.65 : 1,
                      borderTopWidth: 1,
                      borderColor: c.line,
                    })}
                  >
                    <Label kind="label" color={c.muted}>
                      {[m.sport, dateTime(m.startsAt)].filter(Boolean).join(" · ")}
                    </Label>
                    <Label kind="card">{m.title}</Label>
                    <Label kind="secondary">
                      {[
                        m.opponent,
                        m.location,
                        m.score &&
                          (m.scoreMode === "sets"
                            ? t("T-5233", {
                                local: m.score.homeSets ?? 0,
                                visitante: m.score.awaySets ?? 0,
                              })
                            : `${m.score.home} – ${m.score.away}`),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Label>
                  </Pressable>
                ),
              )}
            </Card>
          )
        );
      })}
    </>
  );
}

export function SportsScreen({
  id,
  focused,
  open,
  sync,
}: {
  id?: string;
  focused: boolean;
  open: (p: string) => void;
  sync: () => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const [viewport, setViewport] = useState(width);
  const tabletWindow = isTabletWindow(viewport, height, isTabletDevice);
  const wide = tabletWindow && viewport >= 840 && fontScale <= 1.35;
  const [items, setItems] = useState<SportMatch[] | null>(null);
  const [match, setMatch] = useState<SportMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const seenVersion = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<{ match: SportMatch; finish: boolean } | null>(null);
  const active = useRef(false),
    mutation = useRef(false),
    ctrl = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (!active.current || mutation.current || AppState.currentState !== "active") return;
    ctrl.current?.abort();
    const req = new AbortController();
    ctrl.current = req;
    try {
      if (id) {
        const data = await request<{ match: SportMatch }>(
          `${sportsEndpoint}?id=${encodeURIComponent(id)}`,
          { signal: req.signal },
        );
        if (!req.signal.aborted) {
          setMatch(data.match);
          if (data.match.following && seenVersion.current !== data.match.version) sync();
          seenVersion.current = data.match.version;
        }
      } else {
        const data = await request<{ matches: SportMatch[] }>(sportsEndpoint, {
          signal: req.signal,
        });
        if (!req.signal.aborted) setItems(data.matches);
      }
      if (!req.signal.aborted) setReadError(null);
    } catch (e) {
      if (!req.signal.aborted) {
        if (e instanceof ApiError && [403, 404, 428].includes(e.status)) {
          setItems(null);
          setMatch(null);
          setEditor(null);
        }
        setReadError(messageOf(e));
      }
    } finally {
      if (!req.signal.aborted) setRefreshing(false);
    }
  }, [id, sync]);
  const refreshInterval =
    match?.status === "final" ? null : match?.status === "live" ? 12_000 : 60_000;
  useEffect(() => {
    active.current = focused;
    if (!focused) return;
    void reload();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void reload();
    });
    const timer =
      refreshInterval === null ? null : setInterval(() => void reload(), refreshInterval);
    return () => {
      active.current = false;
      ctrl.current?.abort();
      sub.remove();
      if (timer !== null) clearInterval(timer);
    };
  }, [refreshInterval, focused, reload]);
  const follower = tList("T-5227"),
    controls = tList("T-5228"),
    reporter = tList("T-5230");
  async function send(action: string, source: SportMatch, score?: SportScore) {
    if (mutation.current) return;
    ctrl.current?.abort();
    mutation.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await request<{ match: SportMatch }>(sportsEndpoint, {
        method: "POST",
        body: { id: source.id, version: source.version, action, ...(score && { score }) },
      });
      if (active.current) {
        setMatch(data.match);
        setEditor(null);
      }
      if (action === "follow") {
        try {
          if ((await prepareMatchFollow(source.id)) === false && active.current)
            setError(follower[3]);
        } catch {
          if (active.current) setError(follower[3]);
        }
      }
      sync();
    } catch (e) {
      if (active.current) {
        setError(messageOf(e));
        if (e instanceof ApiError && [403, 404, 409, 428].includes(e.status)) setEditor(null);
      }
    } finally {
      mutation.current = false;
      setBusy(false);
      setRefreshing(false);
      if (active.current) void reload();
    }
  }
  const refresh = () => {
    setError(null);
    setRefreshing(true);
    void reload();
  };
  const score = match?.score;
  const started = !!match && Date.parse(match.startsAt) <= Date.now();
  const [homeTeam, awayTeam, , , , , pointLabel] = tList("T-5229");
  const teams = { home: homeTeam, away: match?.opponent || awayTeam };
  const reporterText =
    match &&
    (match.claimed || match.status !== "final") &&
    (match.mine
      ? reporter[2]
      : match.reporterName
        ? t("T-5280", { nombre: match.reporterName })
        : match.claimed
          ? reporter[1]
          : isTabletDevice
            ? t("T-5282")
            : reporter[0]);
  const reporting = match && (
    <>
      {reporterText && <Label kind="card">{reporterText}</Label>}
      {match.scoreUpdatedAt && (
        <Label kind="secondary">{t("T-5281", { fecha: dateTime(match.scoreUpdatedAt) })}</Label>
      )}
    </>
  );
  const followButton = match && (match.status !== "final" || match.following) && (
    <Button
      secondary={match.following || (isTabletDevice && (match.mine || !match.claimed))}
      disabled={busy}
      label={follower[match.following ? 1 : 0]}
      onPress={() => void send(match.following ? "unfollow" : "follow", match)}
    />
  );
  const reportActions = match && match.status !== "final" && !editor && match.canReport && (
    <>
      {!match.claimed && (
        <Button
          secondary={!isTabletDevice}
          label={controls[0]}
          disabled={busy}
          onPress={() => void send("claim", match)}
        />
      )}
      {match.mine && (
        <>
          {match.status === "scheduled" && started && (
            <Button label={controls[2]} disabled={busy} onPress={() => void send("start", match)} />
          )}
          {match.status === "live" && score && (
            <>
              {!isTabletDevice && (
                <>
                  {(["home", "away"] as const).map((side) => (
                    <Button
                      key={side}
                      disabled={busy || score[side] >= 999}
                      label={pointLabel.replace("{equipo}", teams[side])}
                      onPress={() =>
                        void send(side === "home" ? "point-home" : "point-away", match)
                      }
                    />
                  ))}
                  {match.lastPointSide && (
                    <Button
                      secondary
                      disabled={busy}
                      label={t("T-5283", { equipo: teams[match.lastPointSide] })}
                      onPress={() => void send("undo-point", match)}
                    />
                  )}
                </>
              )}
              <Button
                secondary
                label={t("T-5237")}
                disabled={busy}
                onPress={() => setEditor({ match, finish: false })}
              />
            </>
          )}
          {started && (
            <Button
              secondary
              label={controls[3]}
              disabled={busy}
              onPress={() => setEditor({ match, finish: true })}
            />
          )}
          {match.status === "scheduled" && (
            <Button
              secondary
              label={controls[1]}
              disabled={busy}
              onPress={() => void send("release", match)}
            />
          )}
        </>
      )}
    </>
  );
  const scoreEditor = editor && (
    <ScoreEditor
      match={editor.match}
      finish={editor.finish}
      busy={busy}
      cancel={() => {
        setEditor(null);
        setError(null);
      }}
      save={(value) => void send(editor.finish ? "finish" : "score", editor.match, value)}
    />
  );
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={isTabletDevice}
      onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
      contentContainerStyle={{
        padding: tabletWindow ? 28 : 20,
        gap: 16,
        maxWidth: tabletWindow ? desktopPageWidth : 720,
        width: "100%",
        alignSelf: "center",
        paddingBottom: 42,
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {(!isTabletDevice || !editor) && <ErrorText text={error ?? readError} />}
      {(error || readError) && !(match || items) && (
        <Button secondary label={follower[2]} onPress={refresh} />
      )}
      {!error && !readError && !(match || items) && (
        <ActivityIndicator accessibilityLabel={t("T-3020")} />
      )}
      {!id && items && <MatchList matches={items} wide={wide} open={open} />}
      {match && (
        <>
          <View style={{ gap: 6 }}>
            {match.sport && <Label kind="label">{match.sport}</Label>}
            <Label kind="title">{match.title}</Label>
            <Label>{[dateTime(match.startsAt), match.location].filter(Boolean).join(" · ")}</Label>
            {!isTabletDevice && match.opponent && !score && (
              <Label kind="secondary">
                {tList("T-5229")[0]} · {match.opponent}
              </Label>
            )}
          </View>
          {!isTabletDevice && (
            <>
              <PhoneScoreboard match={match} />
              {followButton}
              {!editor && (reporterText || match.scoreUpdatedAt) && (
                <Card>
                  {reporting}
                  {reportActions}
                </Card>
              )}
              {scoreEditor}
            </>
          )}
          {isTabletDevice && (
            <View
              style={{
                flexDirection: wide ? "row" : "column",
                alignItems: wide ? "flex-start" : "stretch",
                gap: 16,
              }}
            >
              <View style={wide ? { flex: editor ? 0.85 : 1.7, minWidth: 0 } : undefined}>
                <TabletScoreboard
                  match={match}
                  busy={busy}
                  editing={!!editor}
                  wide={wide}
                  send={send}
                />
              </View>
              <View style={[{ gap: 12 }, wide && { flex: 1, minWidth: 0 }]}>
                <Card>
                  {reporting}
                  {reportActions}
                  {!editor && followButton}
                </Card>
                {editor && <ErrorText text={error ?? readError} />}
                {scoreEditor}
              </View>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}
