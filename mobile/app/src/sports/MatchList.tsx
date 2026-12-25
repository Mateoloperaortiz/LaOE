import { Pressable, View } from "react-native";
import type { SportMatch } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Card, Label, useColors } from "../theme";
import { dateTime, matchTally } from "./match";

/** Posición del título de cada sección en T-5226. */
const sections = { live: 0, upcoming: 1, final: 2, pending: 3 } as const;
const sectionOrder = [sections.live, sections.upcoming, sections.pending, sections.final];

function sectionOf({ status, startsAt }: SportMatch) {
  if (status !== "scheduled") return sections[status];
  return Date.parse(startsAt) > Date.now() ? sections.upcoming : sections.pending;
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
  const tally = matchTally(match);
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

function PhoneFixture({ match, open }: { match: SportMatch; open: (p: string) => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(`/app/deportes/${match.id}`)}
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
        {[match.sport, dateTime(match.startsAt)].filter(Boolean).join(" · ")}
      </Label>
      <Label kind="card">{match.title}</Label>
      <Label kind="secondary">
        {[match.opponent, match.location, matchTally(match)].filter(Boolean).join(" · ")}
      </Label>
    </Pressable>
  );
}

export function MatchList({
  matches,
  wide,
  open,
}: {
  matches: SportMatch[];
  wide: boolean;
  open: (p: string) => void;
}) {
  const labels = tList("T-5226");
  return (
    <>
      <Label kind="title">{t("T-5225")}</Label>
      {!matches.length && <Label kind="secondary">{labels[4]}</Label>}
      {sectionOrder.map((section) => {
        const direction = section === sections.upcoming ? 1 : -1;
        const items = matches
          .filter((m) => sectionOf(m) === section)
          .sort((a, b) => (Date.parse(a.startsAt) - Date.parse(b.startsAt)) * direction);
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
                  <PhoneFixture key={m.id} match={m} open={open} />
                ),
              )}
            </Card>
          )
        );
      })}
    </>
  );
}
