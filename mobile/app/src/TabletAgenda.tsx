import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { type Row, request, type Screen } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";
import { desktopPageWidth } from "./tabletLayout";
import { Button, Card, ErrorText, Label, useColors } from "./theme";

function TabletAgendaHeader({ screen, open }: { screen: Screen; open: (href: string) => void }) {
  const c = useColors();
  const links = screen.sections.find((s) => s.id === "availability")?.rows ?? [];
  const calendar = links.find((row) => row.href === "/app/ajustes/calendario");
  return (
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
  );
}

type AgendaActions = {
  open: (path: string) => void;
  onRowPress: (row: Row) => void;
  busy: string | null;
};

function AgendaDetail({
  row,
  detail,
  error,
  retry,
  open,
  onRowPress,
  busy,
}: AgendaActions & {
  row: Row;
  detail: Screen | null;
  error: string | null;
  retry: () => void;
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
        <View
          style={{
            alignSelf: "flex-start",
            borderRadius: 7,
            paddingVertical: 3,
            paddingHorizontal: 8,
            backgroundColor: row.badge?.active ? "#ffd84b" : c.selected,
          }}
        >
          <Label kind="label" color={row.badge?.active ? "#001f3e" : c.ink}>
            {row.badge?.label ?? row.meta}
          </Label>
        </View>
      )}
      <Label kind="section">{row.title}</Label>
      <View style={{ gap: 4 }}>
        {date && <Label color={c.muted}>{date}</Label>}
        {location && <Label color={c.muted}>{location}</Label>}
      </View>
      {error ? (
        <>
          <ErrorText text={error} />
          <View style={{ alignSelf: "flex-start" }}>
            <Button label={t("T-245")} secondary onPress={retry} />
          </View>
        </>
      ) : !detail ? (
        <ActivityIndicator accessibilityLabel={t("T-3020")} color={c.action} />
      ) : !entries ? (
        <Label kind="secondary">{t("T-1687")}</Label>
      ) : (
        entries
          .filter((entry) => entry.id !== "when")
          .map((entry) => {
            if (entry.markdown)
              return <Markdown key={entry.id} source={entry.markdown} open={open} />;
            if (entry.href || entry.action)
              return (
                <View key={entry.id} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
                  <Button
                    label={entry.action?.label ?? entry.title}
                    secondary={!entry.primary}
                    disabled={!!busy}
                    onPress={() => onRowPress(entry)}
                  />
                </View>
              );
            return (
              <Label key={entry.id} kind="secondary">
                {[entry.title, entry.detail].filter(Boolean).join(" · ")}
              </Label>
            );
          })
      )}
    </Card>
  );
}

type DetailResult = { attempt: number; row: Row; data: Screen | null; error: string | null };

export function TabletAgenda({
  screen,
  initialActivity,
  focused,
  loading,
  error,
  actionError,
  refresh,
  ...actions
}: AgendaActions & {
  screen: Screen;
  initialActivity: string | null;
  focused: boolean;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  refresh: () => void;
}) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(width);
  const pad = measuredWidth >= 720 ? 24 : 16;
  const wide = (measuredWidth - pad * 2) / Math.max(1, fontScale) >= 1000 && height >= 500;
  const [selectedId, setSelectedId] = useState<string | null>(initialActivity);
  const rows = screen.sections.find((s) => s.id === "agenda")?.rows ?? [];
  const selected =
    rows.find((row) => row.href && row.id === selectedId) ?? rows.find((row) => row.href);
  const list = useRef<FlatList<Row>>(null);
  const previousWide = useRef<boolean | undefined>(undefined);
  const scrollRetry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollAttempts = useRef(0);
  useEffect(() => () => clearTimeout(scrollRetry.current), []);
  function scrollAfterLayout(index: number, delay: number) {
    clearTimeout(scrollRetry.current);
    const targetId = rows[index]?.id;
    scrollRetry.current = setTimeout(() => {
      const view = list.current;
      if (targetId && view?.props.data?.[index]?.id === targetId)
        view.scrollToIndex({ index, animated: false });
    }, delay);
  }
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<DetailResult | null>(null);
  useEffect(() => {
    const href = selected?.href;
    if (!focused || !selected || !href) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const data = await request<Screen>(`/api/mobile/screen?path=${encodeURIComponent(href)}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResponse({ attempt, row: selected, data, error: null });
      } catch (err) {
        if (!controller.signal.aborted)
          setResponse({
            attempt,
            row: selected,
            data: null,
            error: err instanceof Error ? err.message : t("T-033"),
          });
      }
    };
    void load();
    return () => controller.abort();
  }, [selected, focused, attempt]);
  const latest =
    response && selected === response.row && response.attempt === attempt ? response : null;
  const detail = selected && (
    <AgendaDetail
      row={selected}
      {...actions}
      detail={latest?.data ?? null}
      error={latest?.error ?? null}
      retry={() => setAttempt((value) => value + 1)}
    />
  );
  const header = (
    <View style={{ gap: 10, marginBottom: 16 }}>
      <TabletAgendaHeader screen={screen} open={actions.open} />
      {initialActivity && !rows.some((row) => row.id === initialActivity) && (
        <Label kind="secondary">{t("T-1687")}</Label>
      )}
      <ErrorText text={actionError} />
      <ErrorText text={error} />
      {error && (
        <View style={{ alignSelf: "flex-start" }}>
          <Button secondary label={t("T-245")} onPress={refresh} />
        </View>
      )}
    </View>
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
          ref={list}
          data={rows}
          onLayout={() => {
            if (previousWide.current === wide) return;
            previousWide.current = wide;
            clearTimeout(scrollRetry.current);
            const index = rows.findIndex((row) => row.id === selectedId);
            if (index < 1) return;
            scrollAttempts.current = 0;
            scrollAfterLayout(index, 50);
          }}
          onScrollBeginDrag={() => clearTimeout(scrollRetry.current)}
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            if (scrollAttempts.current >= 4) return;
            scrollAttempts.current += 1;
            list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
            scrollAfterLayout(index, 120);
          }}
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
            if (!item.href)
              return (
                <Card>
                  <Label color={c.muted}>{item.title}</Label>
                </Card>
              );
            const current = item.id === selected?.id;
            const day = item.agenda?.day;
            const startsDay = !!day && day !== rows[index - 1]?.agenda?.day;
            return (
              <View>
                {startsDay && (
                  <Label
                    kind="card"
                    accessibilityRole="header"
                    color={c.muted}
                    style={{
                      marginBottom: 8,
                      marginTop: index ? 18 : 0,
                      fontSize: 14,
                      lineHeight: 20,
                    }}
                  >
                    {day[0].toLocaleUpperCase("es") + day.slice(1)}
                  </Label>
                )}
                <Pressable
                  testID={`agenda-event-${item.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={[
                    day,
                    item.agenda?.time,
                    item.title,
                    item.meta,
                    item.badge?.label,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  accessibilityState={{ selected: current, ...(wide ? {} : { expanded: current }) }}
                  onPress={() => {
                    clearTimeout(scrollRetry.current);
                    setSelectedId(item.id);
                  }}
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
                  {item.agenda?.time && (
                    <Label
                      kind="secondary"
                      color={current ? c.ink : c.muted}
                      style={{
                        width: Math.min(measuredWidth * 0.32, 83 * Math.max(1, fontScale)),
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {item.agenda.time}
                    </Label>
                  )}
                  <View style={{ flex: 1, gap: 3 }}>
                    <Label kind="card">{item.title}</Label>
                    {item.meta && <Label kind="secondary">{item.meta}</Label>}
                    {!item.agenda && item.detail && <Label kind="secondary">{item.detail}</Label>}
                  </View>
                  <View style={!wide && current ? { transform: [{ rotate: "90deg" }] } : undefined}>
                    <Icon name="ChevronRight" color={current ? c.ink : c.muted} size={17} />
                  </View>
                </Pressable>
                {!wide && current && <View style={{ marginVertical: 8 }}>{detail}</View>}
              </View>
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
