import { useState } from "react";
import { TextInput, View } from "react-native";
import type { SportMatch, SportScore } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";
import { Field } from "../logistics/controls";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { matchTeams, setsOf, sides } from "./match";

const pointsOf = { home: "home", away: "away" } as const;

type Values = Record<"home" | "away" | "homeSets" | "awaySets" | "period", string>;

function ScoreRow({
  label,
  keys,
  teams,
  values,
  busy,
  change,
}: {
  label: string;
  keys: typeof setsOf | typeof pointsOf;
  teams: { home: string; away: string };
  values: Values;
  busy: boolean;
  change: (key: keyof Values, value: string) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Label kind="card">{label}</Label>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {sides.map((side) => {
          const team = teams[side];
          const key = keys[side];
          return (
            <View key={side} style={{ flex: 1, gap: 4 }}>
              {!isTabletDevice && <Label kind="secondary">{team}</Label>}
              <TextInput
                accessibilityLabel={`${team}, ${label}`}
                keyboardType="number-pad"
                maxLength={3}
                editable={!busy}
                value={values[key]}
                onChangeText={(value) => change(key, value)}
                style={{
                  color: c.ink,
                  backgroundColor: c.subtle,
                  minHeight: 48,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  fontSize: 20,
                }}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function ScoreEditor({
  match,
  finish,
  busy,
  cancel,
  save,
}: {
  match: SportMatch;
  finish: boolean;
  busy: boolean;
  cancel: () => void;
  save: (score: SportScore) => void;
}) {
  const [, , points, sets, current, period] = tList("T-5229");
  const teams = matchTeams(match);
  const buttons = tList("T-5228");
  const isSets = match.scoreMode === "sets";
  const [values, setValues] = useState<Values>(() => ({
    home: String(match.score?.home ?? 0),
    away: String(match.score?.away ?? 0),
    homeSets: String(match.score?.homeSets ?? 0),
    awaySets: String(match.score?.awaySets ?? 0),
    period: match.score?.period ?? "",
  }));
  const [invalid, setInvalid] = useState(false);
  const change = (key: keyof Values, value: string) =>
    setValues((old) => ({ ...old, [key]: value }));
  function submit() {
    const counts = [
      values.home,
      values.away,
      ...(isSets ? [values.homeSets, values.awaySets] : []),
    ];
    if (counts.some((n) => !/^\d{1,3}$/.test(n))) {
      setInvalid(true);
      return;
    }
    save({
      home: Number(values.home),
      away: Number(values.away),
      period: values.period.trim(),
      homeSets: isSets ? Number(values.homeSets) : null,
      awaySets: isSets ? Number(values.awaySets) : null,
    });
  }
  const row = { teams, values, busy, change };
  const submitButton = <Button busy={busy} label={buttons[finish ? 5 : 6]} onPress={submit} />;
  const cancelButton = <Button secondary disabled={busy} label={buttons[7]} onPress={cancel} />;
  return (
    <Card>
      <Label kind="section">{finish ? buttons[3] : buttons[4]}</Label>
      {isTabletDevice && (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Label kind="card" style={{ flex: 1 }}>
            {teams.home}
          </Label>
          <Label kind="card" style={{ flex: 1 }}>
            {teams.away}
          </Label>
        </View>
      )}
      {isSets && <ScoreRow label={sets} keys={setsOf} {...row} />}
      <ScoreRow label={isSets ? current : points} keys={pointsOf} {...row} />
      <Field
        label={period}
        limit={40}
        value={values.period}
        change={(value) => change("period", value)}
      />
      <ErrorText text={invalid ? t("T-5232") : null} />
      {isTabletDevice ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <View style={{ flexGrow: 2, flexBasis: 180 }}>{submitButton}</View>
          <View style={{ flexGrow: 1, flexBasis: 100 }}>{cancelButton}</View>
        </View>
      ) : (
        <>
          {submitButton}
          {cancelButton}
        </>
      )}
    </Card>
  );
}
