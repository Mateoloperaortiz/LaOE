import { useWindowDimensions, View } from "react-native";
import type { AvailabilityPanelData } from "@/shared/lib/mobile-logistics";
import type { Section } from "../api";
import { Choice } from "../controls";
import { t } from "../copy";
import { TabletLinks } from "../TabletPage";
import { isTabletDevice } from "../tabletDevice";
import { Card, ErrorText, Label } from "../theme";
import { AvailabilityCalendar } from "./AvailabilityCalendar";
import { AvailabilitySelection } from "./AvailabilitySelection";
import { PollProposal } from "./PollProposal";
import { TabletWorkArea } from "./TabletWorkArea";
import { useAvailability } from "./useAvailability";

function Context({ data, open }: { data: AvailabilityPanelData; open: (path: string) => void }) {
  return (
    <>
      <Label kind="secondary">{t("T-4604")}</Label>
      {data.termLabel && <Label kind="secondary">{data.termLabel}</Label>}
      {data.groups.length > 0 && (
        <Choice
          label={t("T-4653")}
          options={data.groups.map((g) => ({ value: `${g.type}:${g.id}`, label: g.name }))}
          value={data.group ? `${data.group.type}:${data.group.id}` : ""}
          select={(v) => open(`/app/disponibilidad?${new URLSearchParams({ grupo: v })}`)}
        />
      )}
      {!data.groups.length && !data.pollId && <Label>{t("T-4614")}</Label>}
    </>
  );
}

function Meetings({
  polls,
  busy,
  open,
}: {
  polls: Section;
  busy: boolean;
  open: (path: string) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      {polls.title && <Label kind="section">{polls.title}</Label>}
      {polls.rows.map((row) => {
        const { href } = row;
        return href ? (
          <TabletLinks key={row.id} rows={[row]} busy={busy} pressRow={() => open(href)} />
        ) : (
          <Card key={row.id}>
            <Label kind="secondary">{row.title}</Label>
          </Card>
        );
      })}
    </View>
  );
}

export function AvailabilityView({
  data,
  polls,
  open,
  reload,
}: {
  data: AvailabilityPanelData;
  polls?: Section;
  open: (path: string) => void;
  reload: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const state = useAvailability(data, open, reload);
  const context = <Context data={data} open={open} />;
  const calendar = <AvailabilityCalendar data={data} state={state} />;
  const selection = <AvailabilitySelection data={data} state={state} />;
  const footer = (
    <>
      <PollProposal data={data} state={state} />
      <ErrorText text={state.message || null} />
    </>
  );
  if (!isTabletDevice)
    return (
      <View style={{ gap: 16 }} onLayout={(e) => state.setWide(e.nativeEvent.layout.width >= 720)}>
        {context}
        <Card>
          {calendar}
          {selection}
        </Card>
        {footer}
      </View>
    );
  const weekWidth = Math.max(560, 68 * data.days.length + 96) * Math.max(1, fontScale);
  const meetings = polls && <Meetings polls={polls} busy={state.busy} open={open} />;
  const tabletCalendar = (
    <Card onLayout={(e) => state.setWide(e.nativeEvent.layout.width >= weekWidth)}>{calendar}</Card>
  );
  return (
    <TabletWorkArea
      first={
        <>
          <Card>{context}</Card>
          {meetings}
          <Card>{selection}</Card>
          {footer}
        </>
      }
      second={tabletCalendar}
      compact={
        <>
          <Card>{context}</Card>
          {meetings}
          {tabletCalendar}
          <Card>{selection}</Card>
          {footer}
        </>
      }
      firstShare={0.32}
    />
  );
}
