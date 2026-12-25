import { useState } from "react";
import { TextInput, View } from "react-native";
import type { SportMatch, SportScore } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";
import { Field } from "../logistics/controls";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label, useColors } from "../theme";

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
  const c = useColors();
  const [oe, away, points, sets, current, period] = tList("T-5229");
  const buttons = tList("T-5228");
  const isSets = match.scoreMode === "sets";
  const [values, setValues] = useState(() => ({
    home: String(match.score?.home ?? 0),
    away: String(match.score?.away ?? 0),
    homeSets: String(match.score?.homeSets ?? 0),
    awaySets: String(match.score?.awaySets ?? 0),
    period: match.score?.period ?? "",
  }));
  const [invalid, setInvalid] = useState(false);
  function row(label: string, home: "home" | "homeSets", visitor: "away" | "awaySets") {
    return (
      <View style={{ gap: 6 }}>
        <Label kind="card">{label}</Label>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {([home, visitor] as const).map((key) => {
            const team = key === home ? oe : match.opponent || away;
            return (
              <View key={key} style={{ flex: 1, gap: 4 }}>
                {!isTabletDevice && <Label kind="secondary">{team}</Label>}
                <TextInput
                  accessibilityLabel={`${team}, ${label}`}
                  keyboardType="number-pad"
                  maxLength={3}
                  editable={!busy}
                  value={values[key]}
                  onChangeText={(value) => setValues((old) => ({ ...old, [key]: value }))}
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
  function submit() {
    if (
      [values.home, values.away, ...(isSets ? [values.homeSets, values.awaySets] : [])].some(
        (n) => !/^\d{1,3}$/.test(n),
      )
    ) {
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
  return (
    <Card>
      <Label kind="section">{finish ? buttons[3] : buttons[4]}</Label>
      {isTabletDevice && (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Label kind="card" style={{ flex: 1 }}>
            {oe}
          </Label>
          <Label kind="card" style={{ flex: 1 }}>
            {match.opponent || away}
          </Label>
        </View>
      )}
      {isSets && row(sets, "homeSets", "awaySets")}
      {row(isSets ? current : points, "home", "away")}
      <Field
        label={period}
        limit={40}
        value={values.period}
        change={(v) => setValues((old) => ({ ...old, period: v }))}
      />
      <ErrorText text={invalid ? t("T-5232") : null} />
      {isTabletDevice ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <View style={{ flexGrow: 2, flexBasis: 180 }}>
            <Button busy={busy} label={buttons[finish ? 5 : 6]} onPress={submit} />
          </View>
          <View style={{ flexGrow: 1, flexBasis: 100 }}>
            <Button secondary disabled={busy} label={buttons[7]} onPress={cancel} />
          </View>
        </View>
      ) : (
        <>
          <Button busy={busy} label={buttons[finish ? 5 : 6]} onPress={submit} />
          <Button secondary disabled={busy} label={buttons[7]} onPress={cancel} />
        </>
      )}
    </Card>
  );
}
