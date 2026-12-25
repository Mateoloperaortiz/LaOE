import { useMemo, useState } from "react";
import { View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label } from "../theme";
import { Choice, DateField, Field, useSubmit } from "./controls";
import { TabletWorkArea } from "./TabletWorkArea";
import type { InventoryPanelData } from "./types";

const purposes = ["COMMITTEE_EVENT", "MACROEVENT", "OTHER", "EXCEPTION"] as const;
type Purpose = (typeof purposes)[number];
export function InventoryView({
  data,
  open,
  reload,
}: {
  data: InventoryPanelData;
  open: (h: string) => void;
  reload: () => void;
}) {
  const task = useSubmit();
  const [start, setStart] = useState(data.startsAt),
    [end, setEnd] = useState(data.endsAt);
  const [source, setSource] = useState(data.sources[0]?.value ?? "");
  const sourceData = data.sources.find((s) => s.value === source);
  const [purpose, setPurpose] = useState<Purpose>(
    sourceData?.macro ? "MACROEVENT" : "COMMITTEE_EVENT",
  );
  const [chosen, setChosen] = useState("");
  const event = sourceData?.events.find((e) => e.id === chosen);
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState(data.startsAt.slice(0, 10));
  const [endDate, setEndDate] = useState(data.endsAt.slice(0, 10));
  const [minutes, setMinutes] = useState(""),
    [support, setSupport] = useState(""),
    [reason, setReason] = useState("");
  const [items, setItems] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const labels = tList("T-5189"),
    purposeLabels = tList("T-5220");
  const lines = Object.entries(items)
    .filter(([, q]) => q > 0)
    .map(([itemId, quantity]) => ({ itemId, quantity }));
  const total = lines.reduce((count, i) => count + i.quantity, 0);
  const filtered = useMemo(
    () =>
      data.items.filter((i) =>
        `${i.name} ${i.location} ${i.box}`
          .toLocaleLowerCase("es")
          .includes(filter.toLocaleLowerCase("es")),
      ),
    [data.items, filter],
  );
  const rangeEdited = start !== data.startsAt || end !== data.endsAt;
  function picker(v: string) {
    setSource(v);
    setChosen("");
    setPurpose(data.sources.find((s) => s.value === v)?.macro ? "MACROEVENT" : "COMMITTEE_EVENT");
  }
  function add(item: string, n: number, max: number) {
    setItems((prev) => ({ ...prev, [item]: Math.min(max, Math.max(0, (prev[item] ?? 0) + n)) }));
  }
  function submit() {
    if (rangeEdited || !sourceData) return;
    void task.send(
      "inventory.request",
      {
        source,
        purpose,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        requestKey: data.requestKey,
        title: event?.title ?? title,
        eventApprovalId: event?.id ?? "",
        eventStartsOn:
          purpose === "OTHER" ? data.startsAt.slice(0, 10) : (event?.eventOn ?? startDate),
        eventEndsOn: purpose === "OTHER" ? data.endsAt.slice(0, 10) : endDate,
        minutes,
        supportingRecord: support,
        lateReason: reason,
        lines: JSON.stringify(lines),
      },
      () => reload(),
    );
  }
  const canSend =
    data.valid &&
    !rangeEdited &&
    total > 0 &&
    minutes.trim().length >= 3 &&
    (purpose === "COMMITTEE_EVENT"
      ? !!event
      : title.trim().length >= 2 && support.trim().length >= 3);
  const dates = (
    <Card>
      {isTabletDevice && <Label kind="section">{t("T-4307")}</Label>}
      <DateField label={t("T-4305")} value={start} change={setStart} time />
      <DateField label={t("T-4306")} value={end} change={setEnd} time />
      <Label kind="secondary">{t("T-4387")}</Label>
      <Button
        label={t("T-4307")}
        onPress={() => open(`/app/inventario?${new URLSearchParams({ desde: start, hasta: end })}`)}
        disabled={start >= end}
      />
      {(!data.valid || start >= end) && <ErrorText text={t("T-4408")} />}
    </Card>
  );
  const catalogue = data.valid && (
    <Card>
      <Label kind="section">{t("T-4309")}</Label>
      {data.items.length > 0 ? (
        <>
          <Field
            label={t("T-250")}
            value={filter}
            change={(v) => {
              setFilter(v);
              setPage(0);
            }}
          />
          {filtered.slice(24 * page, 24 * (page + 1)).map((i) => (
            <View key={i.id} style={{ gap: 4, paddingVertical: isTabletDevice ? 10 : 5 }}>
              <View
                style={
                  isTabletDevice
                    ? {
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                        flexWrap: "wrap",
                      }
                    : { gap: 4 }
                }
              >
                <View
                  style={
                    isTabletDevice
                      ? { flexGrow: 1, flexShrink: 1, flexBasis: 180, gap: 2 }
                      : { gap: 4 }
                  }
                >
                  <Label kind="card">{i.name}</Label>
                  <Label kind="secondary">
                    {i.location} · {i.box} · {t("T-4309")}: {i.available}
                  </Label>
                </View>
                {sourceData && (
                  <View style={{ flexDirection: "row", gap: 9, alignItems: "center" }}>
                    <Button
                      secondary
                      label="−"
                      accessibilityLabel={t("T-5067", { material: i.name })}
                      disabled={!(items[i.id] > 0) || task.busy}
                      onPress={() => add(i.id, -1, i.available)}
                    />
                    <Label>{items[i.id] ?? 0}</Label>
                    <Button
                      secondary
                      label="+"
                      accessibilityLabel={t("T-5068", { material: i.name })}
                      disabled={(items[i.id] ?? 0) >= i.available || task.busy}
                      onPress={() => add(i.id, 1, i.available)}
                    />
                  </View>
                )}
              </View>
            </View>
          ))}
          {filtered.length > 24 && (
            <View style={{ gap: 8 }}>
              <Label>{t("T-257", { n: page + 1, total: Math.ceil(filtered.length / 24) })}</Label>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  secondary
                  label={tList("T-258")[0]}
                  disabled={page === 0}
                  onPress={() => setPage(page - 1)}
                />
                <Button
                  secondary
                  label={tList("T-258")[1]}
                  disabled={(page + 1) * 24 >= filtered.length}
                  onPress={() => setPage(page + 1)}
                />
              </View>
            </View>
          )}
        </>
      ) : (
        <Label>{t("T-4358")}</Label>
      )}
      {!sourceData && <Label kind="secondary">{t("T-4319")}</Label>}
    </Card>
  );
  const form = sourceData && data.valid && data.items.length > 0 && (
    <Card>
      <Label kind="section">{labels[1]}</Label>
      <Choice label={t("T-4315")} value={source} options={data.sources} select={picker} />
      <Choice
        label={labels[6]}
        value={purpose}
        options={purposes.flatMap((p, i) =>
          (sourceData.macro ? p === "MACROEVENT" || p === "OTHER" : p !== "MACROEVENT")
            ? [{ value: p, label: purposeLabels[i] }]
            : [],
        )}
        select={(v) => {
          setPurpose(v);
          setChosen("");
        }}
      />
      {purpose === "COMMITTEE_EVENT" ? (
        <Choice
          label={labels[7]}
          value={chosen}
          options={sourceData.events.map((e) => ({
            value: e.id,
            label: `${e.title} · ${e.eventOn}`,
          }))}
          select={(id) => {
            setChosen(id);
            const next = sourceData.events.find((e) => e.id === id);
            if (next) {
              setStartDate(next.eventOn);
              setEndDate(next.eventOn);
            }
          }}
        />
      ) : (
        <Field label={labels[13]} value={support} change={setSupport} multi limit={2000} />
      )}
      {event ? (
        <Label kind="card">{event.title}</Label>
      ) : (
        <Field label={t("T-335")} value={title} change={setTitle} limit={180} />
      )}
      {purpose === "OTHER" ? (
        <Label>
          {labels[11]} · {data.endsAt.replace("T", " ")}
        </Label>
      ) : (
        <>
          {event ? (
            <Label>
              {labels[8]} · {event.eventOn}
            </Label>
          ) : (
            <DateField label={labels[8]} value={startDate} change={setStartDate} />
          )}
          <DateField
            label={labels[9]}
            value={endDate}
            min={event?.eventOn ?? startDate}
            change={setEndDate}
          />
        </>
      )}
      <Field label={labels[12]} value={minutes} change={setMinutes} limit={6000} multi />
      {purpose !== "OTHER" && (
        <Field label={labels[14]} value={reason} change={setReason} limit={2000} />
      )}
      {total > 0 && (
        <Label>{(tList("T-5069")[total === 1 ? 0 : 1] ?? "").replace("{n}", String(total))}</Label>
      )}
      <Button label={labels[1]} onPress={submit} busy={task.busy} disabled={!canSend} />
    </Card>
  );
  const error = <ErrorText text={task.message || null} />;
  if (isTabletDevice)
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
        compact={
          <>
            {dates}
            {catalogue}
            {form}
            {error}
          </>
        }
        firstShare={0.4}
      />
    );
  return (
    <View style={{ gap: 16 }}>
      {dates}
      {catalogue}
      {form}
      {error}
    </View>
  );
}
