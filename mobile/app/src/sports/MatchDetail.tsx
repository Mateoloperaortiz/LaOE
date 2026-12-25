import { View } from "react-native";
import type { SportMatch } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label } from "../theme";
import { dateTime, matchTeams, sides } from "./match";
import { PhoneScoreboard, TabletScoreboard } from "./Scoreboard";
import { ScoreEditor } from "./ScoreEditor";
import type { SportsFeed } from "./useSportsFeed";

type Props = { match: SportMatch; feed: SportsFeed };

function reporterText(match: SportMatch) {
  const reporter = tList("T-5230");
  if (!match.claimed && match.status === "final") return null;
  if (match.mine) return reporter[2];
  if (match.reporterName) return t("T-5280", { nombre: match.reporterName });
  if (match.claimed) return reporter[1];
  return isTabletDevice ? t("T-5282") : reporter[0];
}

function ReportStatus({ match }: { match: SportMatch }) {
  const reporter = reporterText(match);
  return (
    <>
      {reporter && <Label kind="card">{reporter}</Label>}
      {match.scoreUpdatedAt && (
        <Label kind="secondary">{t("T-5281", { fecha: dateTime(match.scoreUpdatedAt) })}</Label>
      )}
    </>
  );
}

function FollowButton({ match, feed }: Props) {
  if (match.status === "final" && !match.following) return null;
  return (
    <Button
      secondary={match.following || (isTabletDevice && (match.mine || !match.claimed))}
      disabled={feed.busy}
      label={tList("T-5227")[match.following ? 1 : 0]}
      onPress={() => void feed.send(match.following ? "unfollow" : "follow", match)}
    />
  );
}

function PhonePoints({ match, feed }: Props) {
  const teams = matchTeams(match);
  return (
    <>
      {sides.map((side) => (
        <Button
          key={side}
          disabled={feed.busy || (match.score?.[side] ?? 0) >= 999}
          label={tList("T-5229")[6].replace("{equipo}", teams[side])}
          onPress={() => void feed.send(`point-${side}`, match)}
        />
      ))}
      {match.lastPointSide && (
        <Button
          secondary
          disabled={feed.busy}
          label={t("T-5283", { equipo: teams[match.lastPointSide] })}
          onPress={() => void feed.send("undo-point", match)}
        />
      )}
    </>
  );
}

function ReporterActions({ match, feed }: Props) {
  const { busy, send, edit } = feed;
  const controls = tList("T-5228");
  const started = Date.parse(match.startsAt) <= Date.now();
  const scheduled = match.status === "scheduled";
  return (
    <>
      {scheduled && started && (
        <Button label={controls[2]} disabled={busy} onPress={() => void send("start", match)} />
      )}
      {match.status === "live" && match.score && (
        <>
          {!isTabletDevice && <PhonePoints match={match} feed={feed} />}
          <Button
            secondary
            label={t("T-5237")}
            disabled={busy}
            onPress={() => edit(match, false)}
          />
        </>
      )}
      {started && (
        <Button secondary label={controls[3]} disabled={busy} onPress={() => edit(match, true)} />
      )}
      {scheduled && (
        <Button
          secondary
          label={controls[1]}
          disabled={busy}
          onPress={() => void send("release", match)}
        />
      )}
    </>
  );
}

function ReportActions({ match, feed }: Props) {
  if (match.status === "final" || !match.canReport) return null;
  return (
    <>
      {!match.claimed && (
        <Button
          secondary={!isTabletDevice}
          label={tList("T-5228")[0]}
          disabled={feed.busy}
          onPress={() => void feed.send("claim", match)}
        />
      )}
      {match.mine && <ReporterActions match={match} feed={feed} />}
    </>
  );
}

function Editor({ feed: { editor, busy, closeEditor, send } }: { feed: SportsFeed }) {
  if (!editor) return null;
  return (
    <ScoreEditor
      match={editor.match}
      finish={editor.finish}
      busy={busy}
      cancel={closeEditor}
      save={(value) => void send(editor.finish ? "finish" : "score", editor.match, value)}
    />
  );
}

function PhoneMatch({ match, feed }: Props) {
  return (
    <>
      <PhoneScoreboard match={match} />
      <FollowButton match={match} feed={feed} />
      {!feed.editor && (reporterText(match) || match.scoreUpdatedAt) && (
        <Card>
          <ReportStatus match={match} />
          <ReportActions match={match} feed={feed} />
        </Card>
      )}
      <Editor feed={feed} />
    </>
  );
}

function TabletMatch({ match, feed, wide }: Props & { wide: boolean }) {
  const editing = !!feed.editor;
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        alignItems: wide ? "flex-start" : "stretch",
        gap: 16,
      }}
    >
      <View style={wide ? { flex: editing ? 0.85 : 1.7, minWidth: 0 } : undefined}>
        <TabletScoreboard
          match={match}
          busy={feed.busy}
          editing={editing}
          wide={wide}
          send={feed.send}
        />
      </View>
      <View style={[{ gap: 12 }, wide && { flex: 1, minWidth: 0 }]}>
        <Card>
          <ReportStatus match={match} />
          {!editing && (
            <>
              <ReportActions match={match} feed={feed} />
              <FollowButton match={match} feed={feed} />
            </>
          )}
        </Card>
        {editing && <ErrorText text={feed.message} />}
        <Editor feed={feed} />
      </View>
    </View>
  );
}

export function MatchDetail({ match, feed, wide }: Props & { wide: boolean }) {
  return (
    <>
      <View style={{ gap: 6 }}>
        {match.sport && <Label kind="label">{match.sport}</Label>}
        <Label kind="title">{match.title}</Label>
        <Label>{[dateTime(match.startsAt), match.location].filter(Boolean).join(" · ")}</Label>
        {!isTabletDevice && match.opponent && !match.score && (
          <Label kind="secondary">
            {matchTeams(match).home} · {match.opponent}
          </Label>
        )}
      </View>
      {isTabletDevice ? (
        <TabletMatch match={match} feed={feed} wide={wide} />
      ) : (
        <PhoneMatch match={match} feed={feed} />
      )}
    </>
  );
}
