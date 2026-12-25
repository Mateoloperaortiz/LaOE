import { type ReactNode, useState } from "react";
import { Modal, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ConsolePanelData } from "../../../../src/shared/lib/mobile-logistics";
import { errorMessage } from "../api";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { printAttendance } from "./attendanceSheet";
import { AttendanceCode, Counts, Polls, Recent } from "./ConsolePanels";
import { TabletWorkArea } from "./TabletWorkArea";
import { type LiveConsole, useLiveConsole } from "./useLiveConsole";

type Mode = "attendance" | "assembly";

function Actions({ data, present }: { data: ConsolePanelData; present: (mode: Mode) => void }) {
  const [error, setError] = useState<string | null>(null);
  async function print() {
    setError(null);
    try {
      await printAttendance(data.print);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <View style={{ gap: 7 }}>
        <Button secondary label={t("T-5005")} onPress={() => present("attendance")} />
        {data.assembly && (
          <Button secondary label={tList("T-4992")[7]} onPress={() => present("assembly")} />
        )}
        <Button secondary label={t("T-4908")} onPress={print} />
      </View>
      <ErrorText text={error} />
    </>
  );
}

function AttendanceProjection({
  attendance,
  code,
  close,
}: {
  attendance: LiveConsole;
  code: ReactNode;
  close: ReactNode;
}) {
  const { counts } = attendance.live;
  const presentCount = (
    <Label kind="title">
      {counts[0]?.value ?? 0} {t("T-5003")}
    </Label>
  );
  if (!isTabletDevice)
    return (
      <>
        {code}
        {presentCount}
        {close}
      </>
    );
  return (
    <TabletWorkArea
      first={code}
      second={
        <Card>
          {presentCount}
          <Counts counts={counts} />
          {close}
        </Card>
      }
      firstShare={0.55}
    />
  );
}

function Projector({
  title,
  mode,
  attendance,
  code,
  dismiss,
}: {
  title: string;
  mode: Mode | null;
  attendance: LiveConsole;
  code: ReactNode;
  dismiss: () => void;
}) {
  const colors = useColors();
  const close = <Button secondary label={t("T-291")} onPress={dismiss} />;
  return (
    <Modal visible={mode !== null} animationType="slide" onRequestClose={dismiss}>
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
          <Label kind="title">{title}</Label>
          {mode === "assembly" ? (
            <>
              <Polls polls={attendance.live.polls.filter((p) => p.status !== "DRAFT")} />
              {close}
            </>
          ) : (
            <AttendanceProjection attendance={attendance} code={code} close={close} />
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Lado del QR: en tableta cabe en su tarjeta ya medida; en el teléfono, en la ventana. */
function codeSize({
  window,
  card,
  presenting,
}: {
  window: number;
  card: number;
  presenting: boolean;
}) {
  if (isTabletDevice) return Math.min(Math.max(80, (card || 256) - 68), presenting ? 380 : 256);
  return Math.max(90, Math.min(window - (presenting ? 100 : 142), presenting ? 380 : 232));
}

export function ConsoleView({ data, reload }: { data: ConsolePanelData; reload: () => void }) {
  const { width } = useWindowDimensions();
  const [cardWidth, setCardWidth] = useState(0);
  const [projectorWidth, setProjectorWidth] = useState(0);
  const [mode, setMode] = useState<Mode | null>(null);
  const attendance = useLiveConsole(data, {
    changed: reload,
    denied() {
      setMode(null);
      reload();
    },
  });
  const { live } = attendance;
  const code = (
    <AttendanceCode
      attendance={attendance}
      size={codeSize({ window: width, card: cardWidth, presenting: false })}
      measure={setCardWidth}
    />
  );
  const actions = <Actions data={data} present={setMode} />;
  const counts = <Counts counts={live.counts} />;
  const recent = <Recent recent={live.recent} />;
  const polls = data.assembly && <Polls polls={live.polls} />;
  const projector = (
    <Projector
      title={data.title}
      mode={mode}
      attendance={attendance}
      code={
        <AttendanceCode
          attendance={attendance}
          size={codeSize({ window: width, card: projectorWidth, presenting: true })}
          measure={setProjectorWidth}
        />
      }
      dismiss={() => setMode(null)}
    />
  );
  if (!isTabletDevice)
    return (
      <View style={{ gap: 14, marginVertical: 10 }}>
        {code}
        {counts}
        {actions}
        {recent}
        {polls}
        {projector}
      </View>
    );
  return (
    <>
      <TabletWorkArea
        first={
          <>
            {code}
            {actions}
          </>
        }
        second={
          <>
            {counts}
            {recent}
            {polls}
          </>
        }
        firstShare={0.42}
      />
      {projector}
    </>
  );
}
