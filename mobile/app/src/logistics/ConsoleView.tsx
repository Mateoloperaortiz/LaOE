import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState, Modal, ScrollView, useWindowDimensions, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ConsoleLive, ConsolePanelData } from "../../../../src/shared/lib/mobile-logistics";
import { ApiError, request } from "../api";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { TabletWorkArea } from "./TabletWorkArea";

function html(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
function fingerprint(d: ConsoleLive) {
  return JSON.stringify([
    d.counts,
    d.recent.map((r) => r.id),
    d.polls.map((p) => [p.id, p.status]),
  ]);
}
function Polls({ polls }: { polls: ConsoleLive["polls"] }) {
  const cards = polls.map((p) => (
    <Card key={p.id}>
      <Label kind="section">{p.question}</Label>
      <Label kind="secondary">
        {p.statusLabel} · {t("T-5000", { n: p.voters })}
      </Label>
      {p.results ? (
        p.results.map((r) => (
          <Label key={r.option}>
            {r.option} · {r.votes}
          </Label>
        ))
      ) : (
        <>
          <Label>{t("T-5001")}</Label>
          {p.options.map((o) => (
            <Label key={o}>{o}</Label>
          ))}
        </>
      )}
    </Card>
  ));
  if (isTabletDevice && cards.length > 1)
    return (
      <View style={{ gap: 12 }}>
        {polls.map(
          (p, index) =>
            index % 2 === 0 && (
              <TabletWorkArea
                key={p.id}
                first={cards[index]}
                second={cards[index + 1]}
                firstShare={0.5}
              />
            ),
        )}
      </View>
    );
  return <View style={{ gap: 12 }}>{cards}</View>;
}
export function ConsoleView({ data, reload }: { data: ConsolePanelData; reload: () => void }) {
  const focused = useIsFocused(),
    colors = useColors(),
    { width } = useWindowDimensions();
  const [qrWidth, setQrWidth] = useState(0),
    [projectorWidth, setProjectorWidth] = useState(0);
  const [live, setLive] = useState(data.live),
    [received, setReceived] = useState(Date.now),
    [now, setNow] = useState(Date.now),
    [valid, setValid] = useState(true);
  const [mode, setMode] = useState<"attendance" | "assembly" | null>(null),
    [printError, setPrintError] = useState<string | null>(null);
  const refresh = useRef(reload);
  refresh.current = reload;
  const known = useRef(fingerprint(data.live));
  useEffect(() => {
    if (!focused) {
      setValid(false);
      return;
    }
    let controller: AbortController | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      cancelled = false;
    const stop = () => {
      controller?.abort();
      clearTimeout(timer);
    };
    async function poll() {
      if (cancelled || AppState.currentState === "background") return;
      const run = new AbortController();
      controller = run;
      try {
        const value = await request<ConsoleLive>(
          `/api/mobile/field/live?occasion=${encodeURIComponent(data.id)}`,
          { signal: run.signal },
        );
        if (run.signal.aborted) return;
        const arrived = Date.now();
        setLive(value);
        setReceived(arrived);
        setNow(arrived);
        setValid(true);
        const signature = fingerprint(value);
        if (signature !== known.current) {
          known.current = signature;
          refresh.current();
        }
      } catch (error) {
        if (!run.signal.aborted && error instanceof ApiError) {
          setValid(false);
          if ([401, 403, 404, 428].includes(error.status)) {
            setMode(null);
            run.abort();
            refresh.current();
          }
        }
      } finally {
        if (!run.signal.aborted && !cancelled) timer = setTimeout(poll, 4000);
      }
    }
    const interval = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener("change", (s) => {
      stop();
      if (s === "active") void poll();
      else setValid(false);
    });
    void poll();
    return () => {
      cancelled = true;
      stop();
      clearInterval(interval);
      subscription.remove();
    };
  }, [data.id, focused]);
  const seconds = live.code
    ? Math.max(0, live.code.secondsLeft - Math.floor((now - received) / 1000))
    : null;
  const current = valid && (seconds === null || seconds > 0);
  async function print() {
    setPrintError(null);
    try {
      const { printAsync } = await import("expo-print");
      const { heading, summary, columns, rows } = data.print;
      const tableRows = rows
        .map((r) => `<tr>${r.map((c) => `<td>${html(c)}</td>`).join("")}</tr>`)
        .join("");
      await printAsync({
        html: `<!doctype html><html lang="es"><meta charset="utf-8"><style>body{font:13px system-ui;color:#001f3e}h1{font-size:24px}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:7px;border-bottom:1px solid #bbb}tr{break-inside:avoid}</style><h1>${html(heading)}</h1><p>${html(summary)}</p><table><thead><tr>${columns.map((c) => `<th>${html(c)}</th>`).join("")}</tr></thead><tbody>${tableRows}</tbody></table></html>`,
      });
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : t("T-033"));
    }
  }
  function qr(presenting = false) {
    const frameWidth = presenting ? projectorWidth : qrWidth;
    const size = isTabletDevice
      ? Math.min(Math.max(80, (frameWidth || 256) - 68), presenting ? 380 : 256)
      : Math.max(90, Math.min(width - (presenting ? 100 : 142), presenting ? 380 : 232));
    return (
      <Card
        style={{ alignItems: "center" }}
        onLayout={
          isTabletDevice
            ? ({ nativeEvent }) =>
                (presenting ? setProjectorWidth : setQrWidth)(nativeEvent.layout.width)
            : undefined
        }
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
              <Label kind="section">
                {t("T-587", { codigo: live.code.value, s: seconds ?? 0 })}
              </Label>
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
  const counts = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {live.counts.map((c) => (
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
  const recent = (
    <Card>
      <Label kind="section">{t("T-603")}</Label>
      {live.recent.length ? (
        live.recent.map((r) => (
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
  const actions = (
    <>
      <View style={{ gap: 7 }}>
        <Button secondary label={t("T-5005")} onPress={() => setMode("attendance")} />
        {data.assembly && (
          <Button secondary label={tList("T-4992")[7]} onPress={() => setMode("assembly")} />
        )}
        <Button secondary label={t("T-4908")} onPress={print} />
      </View>
      <ErrorText text={printError} />
    </>
  );
  const close = <Button secondary label={t("T-291")} onPress={() => setMode(null)} />;
  const projector = (
    <Modal visible={mode !== null} animationType="slide" onRequestClose={() => setMode(null)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView
          contentContainerStyle={{
            gap: 16,
            padding: 22,
            width: "100%",
            maxWidth: isTabletDevice ? 1080 : 820,
            alignSelf: "center",
          }}
        >
          <Label kind="title">{data.title}</Label>
          {mode === "assembly" ? (
            <>
              <Polls polls={live.polls.filter((p) => p.status !== "DRAFT")} />
              {close}
            </>
          ) : isTabletDevice ? (
            <TabletWorkArea
              first={qr(true)}
              second={
                <Card>
                  <Label kind="title">
                    {live.counts[0]?.value ?? 0} {t("T-5003")}
                  </Label>
                  {counts}
                  {close}
                </Card>
              }
              firstShare={0.55}
            />
          ) : (
            <>
              {qr(true)}
              <Label kind="title">
                {live.counts[0]?.value ?? 0} {t("T-5003")}
              </Label>
              {close}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
  if (isTabletDevice)
    return (
      <>
        <TabletWorkArea
          first={
            <>
              {qr()}
              {actions}
            </>
          }
          second={
            <>
              {counts}
              {recent}
              {data.assembly && <Polls polls={live.polls} />}
            </>
          }
          firstShare={0.42}
        />
        {projector}
      </>
    );
  return (
    <View style={{ gap: 14, marginVertical: 10 }}>
      {qr()}
      {counts}
      {actions}
      {recent}
      {data.assembly && <Polls polls={live.polls} />}
      {projector}
    </View>
  );
}
