import { View } from "react-native";
import type { InventoryPanelData } from "@/shared/lib/mobile-logistics";
import { Choice, DateTimeField, Field } from "../controls";
import { t, tItem, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label } from "../theme";
import { InventoryCatalogue } from "./InventoryCatalogue";
import { TabletWorkArea } from "./TabletWorkArea";
import { type InventoryRequest, purposes, useInventoryRequest } from "./useInventoryRequest";

type Source = InventoryPanelData["sources"][number];
type Props = { data: InventoryPanelData; request: InventoryRequest };

function LoanDates({ data, request, open }: Props & { open: (href: string) => void }) {
  const { start, end } = request;
  return (
    <Card>
      {isTabletDevice && <Label kind="section">{t("T-4307")}</Label>}
      <DateTimeField label={t("T-4305")} value={start} change={request.setStart} time />
      <DateTimeField label={t("T-4306")} value={end} change={request.setEnd} time />
      <Label kind="secondary">{t("T-4387")}</Label>
      <Button
        label={t("T-4307")}
        onPress={() => open(`/app/inventario?${new URLSearchParams({ desde: start, hasta: end })}`)}
        disabled={start >= end}
      />
      {(!data.valid || start >= end) && <ErrorText text={t("T-4408")} />}
    </Card>
  );
}

function purposeOptions({ macro }: Source) {
  const labels = tList("T-5220");
  return purposes
    .map((value, i) => ({ value, label: labels[i] }))
    .filter(({ value }) =>
      macro ? value === "MACROEVENT" || value === "OTHER" : value !== "MACROEVENT",
    );
}

/** El evento sale de un aval aprobado o se escribe a mano con su respaldo. */
function EventFields({ source, request }: { source: Source; request: InventoryRequest }) {
  const labels = tList("T-5189");
  const { event } = request;
  return (
    <>
      {request.purpose === "COMMITTEE_EVENT" ? (
        <Choice
          label={labels[7]}
          value={event?.id ?? ""}
          options={source.events.map((e) => ({ value: e.id, label: `${e.title} · ${e.eventOn}` }))}
          select={request.chooseEvent}
        />
      ) : (
        <Field
          label={labels[13]}
          value={request.support}
          change={request.setSupport}
          multi
          limit={2000}
        />
      )}
      {event ? (
        <Label kind="card">{event.title}</Label>
      ) : (
        <Field label={t("T-335")} value={request.title} change={request.setTitle} limit={180} />
      )}
    </>
  );
}

function EventDates({ data, request }: Props) {
  const labels = tList("T-5189");
  const { event, startDate } = request;
  if (request.purpose === "OTHER")
    return (
      <Label>
        {labels[11]} · {data.endsAt.replace("T", " ")}
      </Label>
    );
  return (
    <>
      {event ? (
        <Label>
          {labels[8]} · {event.eventOn}
        </Label>
      ) : (
        <DateTimeField label={labels[8]} value={startDate} change={request.setStartDate} />
      )}
      <DateTimeField
        label={labels[9]}
        value={request.endDate}
        min={event?.eventOn ?? startDate}
        change={request.setEndDate}
      />
    </>
  );
}

function RequestForm({ data, request, source }: Props & { source: Source }) {
  const labels = tList("T-5189");
  const { total } = request;
  return (
    <Card>
      <Label kind="section">{labels[1]}</Label>
      <Choice
        label={t("T-4315")}
        value={source.value}
        options={data.sources}
        select={request.chooseSource}
      />
      <Choice
        label={labels[6]}
        value={request.purpose}
        options={purposeOptions(source)}
        select={request.choosePurpose}
      />
      <EventFields source={source} request={request} />
      <EventDates data={data} request={request} />
      <Field
        label={labels[12]}
        value={request.minutes}
        change={request.setMinutes}
        limit={6000}
        multi
      />
      {request.purpose !== "OTHER" && (
        <Field label={labels[14]} value={request.reason} change={request.setReason} limit={2000} />
      )}
      {total > 0 && <Label>{tItem("T-5069", total === 1 ? 0 : 1, { n: total })}</Label>}
      <Button
        label={labels[1]}
        onPress={request.submit}
        busy={request.busy}
        disabled={!request.canSend}
      />
    </Card>
  );
}

export function InventoryView({
  data,
  open,
  reload,
}: {
  data: InventoryPanelData;
  open: (href: string) => void;
  reload: () => void;
}) {
  const request = useInventoryRequest(data, reload);
  const { source } = request;
  const dates = <LoanDates data={data} request={request} open={open} />;
  const catalogue = data.valid && <InventoryCatalogue data={data} request={request} />;
  const form = source && data.valid && data.items.length > 0 && (
    <RequestForm data={data} request={request} source={source} />
  );
  const error = <ErrorText text={request.message || null} />;
  const stacked = (
    <>
      {dates}
      {catalogue}
      {form}
      {error}
    </>
  );
  if (!isTabletDevice) return <View style={{ gap: 16 }}>{stacked}</View>;
  return (
    <TabletWorkArea
      first={
        <>
          {dates}
          {form}
          {error}
        </>
      }
      second={catalogue}
      compact={stacked}
      firstShare={0.4}
    />
  );
}
