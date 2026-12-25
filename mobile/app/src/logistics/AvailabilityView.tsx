import { useState } from "react";
import { Alert, Pressable, useWindowDimensions, View } from "react-native";
import type { Section } from "../api";
import { t } from "../copy";
import { TabletLinks } from "../TabletPage";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { Choice, DateField, Field, useSubmit } from "./controls";
import { TabletWorkArea } from "./TabletWorkArea";
import type { AvailabilityPanelData } from "./types";

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
function halfHours(start: number, end: number) {
  return Array.from({ length: (end - start) / 30 }, (_, i) => start + i * 30);
}
function Step({
  label,
  value,
  set,
  min,
  max,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  min: number;
  max: number;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <Label>
        {label} · {clock(value)}
      </Label>
      <Button
        secondary
        label="−"
        accessibilityLabel={`${label} ${clock(value - 30)}`}
        onPress={() => set(value - 30)}
        disabled={value <= min}
      />
      <Button
        secondary
        label="+"
        accessibilityLabel={`${label} ${clock(value + 30)}`}
        onPress={() => set(value + 30)}
        disabled={value >= max}
      />
    </View>
  );
}
function confirmed(title: string, label: string, action: () => void) {
  Alert.alert(label, title, [
    { text: t("T-254"), style: "cancel" },
    { text: label, style: "destructive", onPress: action },
  ]);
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
  const c = useColors();
  const task = useSubmit();
  const { fontScale } = useWindowDimensions();
  const [slots, setSlots] = useState(() => new Set(data.slots));
  const [day, setDay] = useState("0");
  const [compare, setCompare] = useState(false);
  const [inspected, setInspected] = useState<number | null>(null);
  const [wide, setWide] = useState(false);
  const [allDays, setAllDays] = useState(isTabletDevice);
  const [bulk, setBulk] = useState(false);
  const [start, setStart] = useState(data.startMinute);
  const [end, setEnd] = useState(data.endMinute);
  const [create, setCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(data.today);
  const [dates, setDates] = useState<string[]>([]);
  const [from, setFrom] = useState(480);
  const [until, setUntil] = useState(1200);
  const dirty =
    Array.from(slots)
      .sort((a, b) => a - b)
      .join(",") !== data.slots.join(",");
  const groupKey = data.group ? `${data.group.type}:${data.group.id}` : "";
  const showAll = allDays && wide;
  const days = showAll ? data.days.map((_, i) => i) : [Number(day)];
  const hours = halfHours(data.startMinute, data.endMinute);
  function range(mark: boolean) {
    setSlots((before) => {
      const next = new Set(before);
      for (const minute of halfHours(start, end)) {
        const slot = Number(day) * 48 + minute / 30;
        if (mark) next.add(slot);
        else next.delete(slot);
      }
      return next;
    });
  }
  function save(remove: boolean) {
    void task.send(
      remove ? "availability.withdraw" : "availability.save",
      {
        termId: data.termId,
        pollId: data.pollId ?? "",
        revision: data.revision,
        slots: JSON.stringify([...slots]),
      },
      () => reload(),
    );
  }
  function sendPoll() {
    if (!data.group) return;
    void task.send(
      "availability.create",
      {
        title,
        termId: data.termId,
        groupType: data.group.type,
        groupId: data.group.id,
        dates: JSON.stringify(dates),
        startMinute: String(from),
        endMinute: String(until),
      },
      open,
    );
  }
  const comparison = data.comparison;
  function cell(index: number, minute: number) {
    const slot = index * 48 + minute / 30;
    const selected = compare ? slot === inspected : slots.has(slot);
    const count = comparison?.counts[slot] ?? 0;
    const text = compare ? `${count}/${comparison?.total}` : selected ? "✓" : "—";
    const label = t("T-4622", {
      día: data.days[index],
      inicio: clock(minute),
      fin: clock(minute + 30),
      estado: compare
        ? t("T-4618", { n: count, total: comparison?.total ?? 0 })
        : t(selected ? "T-4620" : "T-4621"),
    });
    return (
      <Pressable
        accessibilityRole={compare ? "button" : "checkbox"}
        accessibilityLabel={label}
        accessibilityState={compare ? { selected } : { checked: selected, disabled: data.closed }}
        key={slot}
        disabled={!compare && (data.closed || task.busy)}
        onPress={() => {
          if (compare) setInspected(slot);
          else
            setSlots((prev) => {
              const n = new Set(prev);
              if (n.has(slot)) n.delete(slot);
              else n.add(slot);
              return n;
            });
        }}
        style={{
          minWidth: showAll ? 0 : 86,
          flex: showAll ? 1 : undefined,
          minHeight: 44,
          paddingHorizontal: 6,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? c.action : compare && count ? c.selected : c.panel,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 8,
        }}
      >
        <Label kind="label" color={selected ? c.onAction : c.ink}>
          {showAll ? text : `${clock(minute)}  ${text}`}
        </Label>
      </Pressable>
    );
  }
  const context = (
    <>
      <Label kind="secondary">{t("T-4604")}</Label>
      {data.termLabel && <Label kind="secondary">{data.termLabel}</Label>}
      {!!data.groups.length && (
        <Choice
          label={t("T-4653")}
          options={data.groups.map((g) => ({ value: `${g.type}:${g.id}`, label: g.name }))}
          value={groupKey}
          select={(v) => open(`/app/disponibilidad?${new URLSearchParams({ grupo: v })}`)}
        />
      )}
      {!data.groups.length && !data.pollId && <Label>{t("T-4614")}</Label>}
    </>
  );
  const calendar = (
    <>
      {comparison ? (
        <Choice
          label={data.group?.name ?? t("T-4612")}
          options={[
            { value: "me", label: t(data.pollId ? "T-4644" : "T-4601") },
            { value: "group", label: t("T-4645") },
          ]}
          select={(v) => setCompare(v === "group")}
          value={compare ? "group" : "me"}
        />
      ) : (
        <Label kind="section">{t(data.pollId ? "T-4644" : "T-4601")}</Label>
      )}
      {compare && comparison ? (
        <Label>{t("T-4615", { n: comparison.answered, total: comparison.total })}</Label>
      ) : (
        <Label>{t("T-4605")}</Label>
      )}
      {wide && (
        <Button
          secondary
          label={t(showAll ? "T-4677" : "T-4676")}
          onPress={() => setAllDays(!showAll)}
        />
      )}
      {!showAll && (
        <Choice
          label={t("T-4656")}
          options={data.days.map((label, i) => ({ value: String(i), label }))}
          value={day}
          select={setDay}
        />
      )}
      {showAll ? (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Label style={{ width: 48 }}>{t("T-4674")}</Label>
            {days.map((i) => (
              <Label key={i} kind="label" style={{ flex: 1 }}>
                {data.days[i]}
              </Label>
            ))}
          </View>
          {hours.map((minute) => (
            <View key={minute} style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
              <Label kind="label" style={{ width: 48 }}>
                {clock(minute)}
              </Label>
              {days.map((i) => cell(i, minute))}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          {hours.map((m) => cell(Number(day), m))}
        </View>
      )}
    </>
  );
  const selection = (
    <>
      {compare && comparison ? (
        <>
          {inspected === null ? (
            <Label>{t("T-4646")}</Label>
          ) : (
            <>
              <Label kind="card">
                {data.days[Math.floor(inspected / 48)]} · {clock((inspected % 48) * 30)}
              </Label>
              <Label>
                {t("T-4618", { n: comparison.counts[inspected] ?? 0, total: comparison.total })}
              </Label>
              <Label>
                {comparison.members
                  .filter((m) => m.slots?.includes(inspected))
                  .map((m) => m.name)
                  .join(" · ") || t("T-4647")}
              </Label>
            </>
          )}
          {!comparison.counts.some((n) => n > 0 && n === comparison.total) && (
            <Label>{t("T-4664")}</Label>
          )}
          {comparison.members.some((m) => m.slots === null) && (
            <Label>
              {t("T-4648")} ·{" "}
              {comparison.members
                .filter((m) => m.slots === null)
                .map((m) => m.name)
                .join(" · ")}
            </Label>
          )}
        </>
      ) : (
        <>
          <Label>{t("T-4675", { n: slots.size })}</Label>
          {dirty && <Label>{t("T-4624")}</Label>}
          {data.closed ? (
            <Label>{t("T-4637")}</Label>
          ) : (
            <>
              <Button secondary label={t("T-4655")} onPress={() => setBulk(!bulk)} />
              {bulk && (
                <>
                  {showAll && (
                    <Choice
                      label={t("T-4656")}
                      options={data.days.map((label, i) => ({ value: String(i), label }))}
                      value={day}
                      select={setDay}
                    />
                  )}
                  <Step
                    label={t("T-4632")}
                    value={start}
                    set={setStart}
                    min={data.startMinute}
                    max={end - 30}
                  />
                  <Step
                    label={t("T-4633")}
                    value={end}
                    set={setEnd}
                    min={start + 30}
                    max={data.endMinute}
                  />
                  <Button secondary label={t("T-4657")} onPress={() => range(true)} />
                  <Button secondary label={t("T-4658")} onPress={() => range(false)} />
                </>
              )}
              <Button label={t("T-4606")} onPress={() => save(false)} disabled={task.busy} />
            </>
          )}
          {data.revision !== "0" && (
            <Button
              secondary
              label={t("T-4642")}
              disabled={task.busy}
              onPress={() => confirmed(t("T-4665"), t("T-4642"), () => save(true))}
            />
          )}
        </>
      )}
    </>
  );
  const proposal = (
    <>
      {data.canClose && !data.closed && (
        <Button
          secondary
          label={t("T-4638")}
          disabled={task.busy}
          onPress={() =>
            confirmed(
              t("T-4666"),
              t("T-4638"),
              () => void task.send("availability.close", { pollId: data.pollId ?? "" }, reload),
            )
          }
        />
      )}
      {data.group &&
        !data.pollId &&
        (data.canCreate ? (
          <Card>
            <Button secondary label={t("T-4626")} onPress={() => setCreate(!create)} />
            {create && (
              <>
                <Field label={t("T-4627")} value={title} change={setTitle} limit={120} />
                <Label>{t("T-4629")}</Label>
                <DateField
                  label={t("T-4628")}
                  value={date}
                  min={data.today}
                  max={data.endsOn ?? undefined}
                  change={setDate}
                />
                <Button
                  secondary
                  label={t("T-4630")}
                  disabled={
                    dates.includes(date) ||
                    dates.length >= 14 ||
                    date < data.today ||
                    (!!data.endsOn && date > data.endsOn)
                  }
                  onPress={() => setDates([...dates, date].sort())}
                />
                {dates.map((d) => (
                  <Button
                    key={d}
                    secondary
                    label={t("T-4631", { fecha: d })}
                    onPress={() => setDates(dates.filter((v) => v !== d))}
                  />
                ))}
                <Step label={t("T-4632")} value={from} set={setFrom} min={0} max={until - 30} />
                <Step label={t("T-4633")} value={until} set={setUntil} min={from + 30} max={1440} />
                <Button
                  label={t("T-4634")}
                  disabled={task.busy || title.trim().length < 2 || !dates.length}
                  onPress={sendPoll}
                />
              </>
            )}
          </Card>
        ) : (
          <Label>{t("T-4660")}</Label>
        ))}
    </>
  );
  const error = <ErrorText text={task.message || null} />;
  const meetings = polls && (
    <View style={{ gap: 6 }}>
      {polls.title && <Label kind="section">{polls.title}</Label>}
      {polls.rows.map((row) => {
        const href = row.href;
        return href ? (
          <TabletLinks key={row.id} rows={[row]} busy={task.busy} open={() => open(href)} />
        ) : (
          <Card key={row.id}>
            <Label kind="secondary">{row.title}</Label>
          </Card>
        );
      })}
    </View>
  );
  const tabletCalendar = (
    <Card
      onLayout={({ nativeEvent }) =>
        setWide(
          nativeEvent.layout.width >=
            Math.max(560, 68 * data.days.length + 96) * Math.max(1, fontScale),
        )
      }
    >
      {calendar}
    </Card>
  );
  if (isTabletDevice)
    return (
      <TabletWorkArea
        first={
          <>
            <Card>{context}</Card>
            {meetings}
            <Card>{selection}</Card>
            {proposal}
            {error}
          </>
        }
        second={tabletCalendar}
        compact={
          <>
            <Card>{context}</Card>
            {meetings}
            {tabletCalendar}
            <Card>{selection}</Card>
            {proposal}
            {error}
          </>
        }
        firstShare={0.32}
      />
    );
  return (
    <View style={{ gap: 16 }} onLayout={(e) => setWide(e.nativeEvent.layout.width >= 720)}>
      {context}
      <Card>
        {calendar}
        {selection}
      </Card>
      {proposal}
      {error}
    </View>
  );
}
