import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { errorMessage, loadScreen, type Row, type Screen } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";
import type { LoadedScreen } from "./screen/useScreen";
import type { ScreenActions } from "./screen/useScreenActions";
import { desktopPageWidth } from "./tabletLayout";
import { rowsOf } from "./tabletPageLayout";
import { Button, brand, Card, ErrorText, Label, Pill, useColors } from "./theme";

function TabletAgendaHeader({
  screen,
  missing,
  loaded: { error, refresh },
  actions,
}: {
  screen: Screen;
  /** La actividad del enlace ya no está en la agenda. */
  missing: boolean;
  loaded: LoadedScreen;
  actions: ScreenActions;
}) {
  const c = useColors();
  const open = actions.activate;
  const links = rowsOf(screen, "availability");
  const calendar = links.find((row) => row.href === "/app/ajustes/calendario");
  return (
    <View style={{ gap: 10, marginBottom: 16 }}>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
          <View style={{ flex: 1, minWidth: 260, gap: 6 }}>
            <Label kind="title">{screen.title}</Label>
            {screen.subtitle && <Label color={c.muted}>{screen.subtitle}</Label>}
          </View>
          {calendar?.href && (
            <Button
              label={calendar.title}
              secondary
              onPress={() => calendar.href && open(calendar.href)}
            />
          )}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 24 }}>
          {links
            .filter((row) => row !== calendar && row.href)
            .map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="link"
                onPress={() => row.href && open(row.href)}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Label kind="card" style={{ fontSize: 14, textDecorationLine: "underline" }}>
                  {row.title}
                </Label>
              </Pressable>
            ))}
        </View>
      </View>
      {missing && <Label kind="secondary">{t("T-1687")}</Label>}
      <ErrorText text={actions.form ? null : actions.error} />
      {error && <AgendaError error={error} retry={refresh} />}
    </View>
  );
}

function AgendaDetail({
  row,
  detail,
  error,
  retry,
  actions,
}: {
  row: Row;
  detail: Screen | null;
  error: string | null;
  retry: () => void;
  actions: ScreenActions;
}) {
  const c = useColors();
  const entries = detail?.sections.find((section) => section.id === row.id)?.rows;
  const when = entries?.find((entry) => entry.id === "when");
  const date = row.agenda?.range ?? when?.title ?? row.detail;
  const location = row.agenda?.location ?? when?.detail;
  return (
    <Card
      testID="agenda-detail"
      style={{ padding: 22, gap: 10, borderWidth: 1, borderColor: c.line, borderRadius: 16 }}
    >
      {(row.badge || row.meta) && (
        <Pill
          color={row.badge?.active ? brand.navy : c.ink}
          style={{
            borderRadius: 7,
            paddingVertical: 3,
            paddingHorizontal: 8,
            backgroundColor: row.badge?.active ? brand.yellow : c.selected,
          }}
        >
          {row.badge?.label ?? row.meta}
        </Pill>
      )}
      <Label kind="section">{row.title}</Label>
      <View style={{ gap: 4 }}>
        {date && <Label color={c.muted}>{date}</Label>}
        {location && <Label color={c.muted}>{location}</Label>}
      </View>
      {error ? (
        <AgendaError error={error} retry={retry} />
      ) : !detail ? (
        <ActivityIndicator accessibilityLabel={t("T-3020")} color={c.action} />
      ) : entries ? (
        entries
          .filter((entry) => entry.id !== "when")
          .map((entry) => <AgendaEntry key={entry.id} entry={entry} actions={actions} />)
      ) : (
        <Label kind="secondary">{t("T-1687")}</Label>
      )}
    </Card>
  );
}

function AgendaEntry({ entry, actions }: { entry: Row; actions: ScreenActions }) {
  if (entry.markdown) return <Markdown source={entry.markdown} open={actions.activate} />;
  if (entry.href || entry.action)
    return (
      <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
        <Button
          label={entry.action?.label ?? entry.title}
          secondary={!entry.primary}
          disabled={!!actions.busy}
          onPress={() => actions.pressRow(entry)}
        />
      </View>
    );
  return <Label kind="secondary">{[entry.title, entry.detail].filter(Boolean).join(" · ")}</Label>;
}

function AgendaError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <>
      <ErrorText text={error} />
      <View style={{ alignSelf: "flex-start" }}>
        <Button secondary label={t("T-245")} onPress={retry} />
      </View>
    </>
  );
}

type DetailResult = { attempt: number; row: Row; data: Screen | null; error: string | null };

/** Pide el detalle de la actividad elegida. */
function useActivityDetail(row: Row | undefined, focused: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<DetailResult | null>(null);
  useEffect(() => {
    const href = row?.href;
    if (!focused || !row || !href) return;
    const controller = new AbortController();
    const settle = (result: Pick<DetailResult, "data" | "error">) => {
      if (!controller.signal.aborted) setResponse({ attempt, row, ...result });
    };
    loadScreen(href, controller.signal)
      .then((data) => settle({ data, error: null }))
      .catch((err) => settle({ data: null, error: errorMessage(err) }));
    return () => controller.abort();
  }, [row, focused, attempt]);
  // Una respuesta de otra fila o de otro intento ya no vale.
  const current = response?.row === row && response?.attempt === attempt ? response : null;
  return {
    detail: current?.data ?? null,
    error: current?.error ?? null,
    retry: () => setAttempt((value) => value + 1),
  };
}

/** Al montar o cambiar de disposición, deja a la vista la actividad elegida. */
function useAgendaScroll(rows: Row[], selectedId: string | null, wide: boolean) {
  const list = useRef<FlatList<Row>>(null);
  const previousWide = useRef<boolean | undefined>(undefined);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  const cancel = () => clearTimeout(retry.current);
  useEffect(() => () => clearTimeout(retry.current), []);
  function scrollAfterLayout(index: number, delay: number) {
    cancel();
    const targetId = rows[index]?.id;
    retry.current = setTimeout(() => {
      const view = list.current;
      if (targetId && view?.props.data?.[index]?.id === targetId)
        view.scrollToIndex({ index, animated: false });
    }, delay);
  }
  return {
    list,
    cancel,
    onLayout() {
      if (previousWide.current === wide) return;
      previousWide.current = wide;
      cancel();
      const index = rows.findIndex((row) => row.id === selectedId);
      if (index < 1) return;
      attempts.current = 0;
      scrollAfterLayout(index, 50);
    },
    onFailed({ index, averageItemLength }: { index: number; averageItemLength: number }) {
      if (attempts.current >= 4) return;
      attempts.current += 1;
      list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
      scrollAfterLayout(index, 120);
    },
  };
}

function DayHeading({ day, first }: { day: string; first: boolean }) {
  const c = useColors();
  return (
    <Label
      kind="card"
      accessibilityRole="header"
      color={c.muted}
      style={{ marginBottom: 8, marginTop: first ? 0 : 18, fontSize: 14, lineHeight: 20 }}
    >
      {day[0].toLocaleUpperCase("es") + day.slice(1)}
    </Label>
  );
}

function AgendaRow({
  row,
  heading,
  current,
  wide,
  timeWidth,
  onPress,
  children,
}: {
  row: Row;
  /** El día, solo en la primera actividad de cada uno. */
  heading: ReactNode;
  current: boolean;
  wide: boolean;
  timeWidth: number;
  onPress: () => void;
  /** El detalle, que en pantalla angosta se abre bajo la fila elegida. */
  children: ReactNode;
}) {
  const c = useColors();
  if (!row.href)
    return (
      <Card>
        <Label color={c.muted}>{row.title}</Label>
      </Card>
    );
  return (
    <View>
      {heading}
      <Pressable
        testID={`agenda-event-${row.id}`}
        accessibilityRole="button"
        accessibilityLabel={[
          row.agenda?.day,
          row.agenda?.time,
          row.title,
          row.meta,
          row.badge?.label,
        ]
          .filter(Boolean)
          .join(", ")}
        accessibilityState={{ selected: current, ...(wide ? {} : { expanded: current }) }}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 60,
          borderLeftWidth: 3,
          borderLeftColor: current ? c.action : "transparent",
          borderRadius: 10,
          backgroundColor: current ? c.selected : pressed ? c.subtle : "transparent",
          paddingHorizontal: 12,
          paddingVertical: 10,
        })}
      >
        {row.agenda?.time && (
          <Label
            kind="secondary"
            color={current ? c.ink : c.muted}
            style={{
              width: timeWidth,
              fontVariant: ["tabular-nums"],
            }}
          >
            {row.agenda.time}
          </Label>
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <Label kind="card">{row.title}</Label>
          {row.meta && <Label kind="secondary">{row.meta}</Label>}
          {!row.agenda && row.detail && <Label kind="secondary">{row.detail}</Label>}
        </View>
        <View style={!wide && current ? { transform: [{ rotate: "90deg" }] } : undefined}>
          <Icon name="ChevronRight" color={current ? c.ink : c.muted} size={17} />
        </View>
      </Pressable>
      {!wide && current && <View style={{ marginVertical: 8 }}>{children}</View>}
    </View>
  );
}

export function TabletAgenda({
  screen,
  initialActivityId,
  focused,
  loaded,
  actions,
}: {
  screen: Screen;
  initialActivityId: string | null;
  focused: boolean;
  loaded: LoadedScreen;
  actions: ScreenActions;
}) {
  const c = useColors();
  const { loading, refresh } = loaded;
  const { width, height, fontScale } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(width);
  const pad = measuredWidth >= 720 ? 24 : 16;
  const wide = (measuredWidth - pad * 2) / Math.max(1, fontScale) >= 1000 && height >= 500;
  const [selectedId, setSelectedId] = useState<string | null>(initialActivityId);
  const rows = rowsOf(screen, "agenda");
  const selected =
    rows.find((row) => row.href && row.id === selectedId) ?? rows.find((row) => row.href);
  const scroll = useAgendaScroll(rows, selectedId, wide);
  const activity = useActivityDetail(selected, focused);
  const detail = selected && <AgendaDetail row={selected} actions={actions} {...activity} />;
  const header = (
    <TabletAgendaHeader
      screen={screen}
      missing={!!initialActivityId && !rows.some((row) => row.id === initialActivityId)}
      loaded={loaded}
      actions={actions}
    />
  );
  return (
    <View
      onLayout={({ nativeEvent }) => setMeasuredWidth(nativeEvent.layout.width)}
      style={{
        flex: 1,
        width: "100%",
        maxWidth: desktopPageWidth,
        alignSelf: "center",
        paddingHorizontal: pad,
        paddingTop: wide ? 28 : 0,
      }}
    >
      {wide && header}
      <View style={{ flex: 1, flexDirection: "row", gap: wide ? 24 : 0 }}>
        <FlatList
          ref={scroll.list}
          data={rows}
          onLayout={scroll.onLayout}
          onScrollBeginDrag={scroll.cancel}
          onScrollToIndexFailed={scroll.onFailed}
          keyExtractor={(row) => row.id}
          style={{ flex: 1 }}
          initialNumToRender={12}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 36, paddingTop: wide ? 0 : 20 }}
          ListHeaderComponent={wide ? undefined : header}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={refresh} tintColor={c.action} />
          }
          renderItem={({ item, index }) => {
            const day = item.agenda?.day;
            return (
              <AgendaRow
                row={item}
                heading={
                  day &&
                  day !== rows[index - 1]?.agenda?.day && (
                    <DayHeading day={day} first={index === 0} />
                  )
                }
                current={item.id === selected?.id}
                wide={wide}
                timeWidth={Math.min(measuredWidth * 0.32, 83 * Math.max(1, fontScale))}
                onPress={() => {
                  scroll.cancel();
                  setSelectedId(item.id);
                }}
              >
                {detail}
              </AgendaRow>
            );
          }}
        />
        {wide && selected && (
          <ScrollView
            key={selected.id}
            style={{ flex: 1.12 }}
            contentContainerStyle={{ paddingBottom: 36 }}
          >
            {detail}
          </ScrollView>
        )}
      </View>
    </View>
  );
}
