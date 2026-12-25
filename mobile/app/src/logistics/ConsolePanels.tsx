import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import type { ConsoleLive } from "../../../../src/shared/lib/mobile-logistics";
import { t } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Card, ErrorText, Label, useColors } from "../theme";
import { TabletWorkArea } from "./TabletWorkArea";
import type { LiveConsole } from "./useLiveConsole";

function PollCard({ poll }: { poll: ConsoleLive["polls"][number] }) {
  return (
    <Card>
      <Label kind="section">{poll.question}</Label>
      <Label kind="secondary">
        {poll.statusLabel} · {t("T-5000", { n: poll.voters })}
      </Label>
      {poll.results ? (
        poll.results.map((r) => (
          <Label key={r.option}>
            {r.option} · {r.votes}
          </Label>
        ))
      ) : (
        <>
          <Label>{t("T-5001")}</Label>
          {poll.options.map((o) => (
            <Label key={o}>{o}</Label>
          ))}
        </>
      )}
    </Card>
  );
}

export function Polls({ polls }: { polls: ConsoleLive["polls"] }) {
  if (!isTabletDevice || polls.length < 2)
    return (
      <View style={{ gap: 12 }}>
        {polls.map((poll) => (
          <PollCard key={poll.id} poll={poll} />
        ))}
      </View>
    );
  return (
    <View style={{ gap: 12 }}>
      {polls.map((poll, index) => {
        const next = polls[index + 1];
        return (
          index % 2 === 0 && (
            <TabletWorkArea
              key={poll.id}
              first={<PollCard poll={poll} />}
              second={next && <PollCard poll={next} />}
              firstShare={0.5}
            />
          )
        );
      })}
    </View>
  );
}

/** El QR de asistencia. `size` ya descuenta los bordes de la tarjeta. */
export function AttendanceCode({
  attendance: { live, seconds, current },
  size,
  measure,
}: {
  attendance: LiveConsole;
  size: number;
  measure: (width: number) => void;
}) {
  return (
    <Card
      style={{ alignItems: "center" }}
      onLayout={isTabletDevice ? ({ nativeEvent }) => measure(nativeEvent.layout.width) : undefined}
    >
      <Label kind="section">{t("T-586")}</Label>
      {current ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t("T-586")}
            style={{ backgroundColor: "#fff", padding: 12 }}
          >
            <QRCode value={live.link} size={size} ecl="M" />
          </View>
          {live.code && (
            <Label kind="section">{t("T-587", { codigo: live.code.value, s: seconds ?? 0 })}</Label>
          )}
          <Label selectable kind="secondary">
            {t("T-611", { url: live.link })}
          </Label>
        </>
      ) : (
        <ErrorText text={t("T-3260")} />
      )}
    </Card>
  );
}

export function Counts({ counts }: { counts: ConsoleLive["counts"] }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {counts.map((c) => (
        <View
          key={c.label}
          style={{
            minWidth: 92,
            flexGrow: 1,
            backgroundColor: colors.panel,
            padding: 10,
            borderRadius: 12,
          }}
        >
          <Label kind="section">{c.value}</Label>
          <Label kind="label">{c.label}</Label>
        </View>
      ))}
    </View>
  );
}

export function Recent({ recent }: { recent: ConsoleLive["recent"] }) {
  return (
    <Card>
      <Label kind="section">{t("T-603")}</Label>
      {recent.length ? (
        recent.map((r) => (
          <View key={r.id}>
            <Label kind="card">{r.name}</Label>
            <Label kind="secondary">{r.detail}</Label>
          </View>
        ))
      ) : (
        <Label>{t("T-671")}</Label>
      )}
    </Card>
  );
}
