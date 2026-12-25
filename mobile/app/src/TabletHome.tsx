import { Image } from "expo-image";
import { type ReactNode, useState } from "react";
import { Pressable, type StyleProp, useWindowDimensions, View, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { origin, type Row, type Screen, type Section } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { MemberHomeHeader } from "./MemberHomeHeader";
import { Button, Card, Label, useColors } from "./theme";

type Actions = { onRowPress: (row: Row) => void; busy: string | null };

function Target({
  row,
  onRowPress,
  busy,
  style,
  children,
}: Actions & { row: Row; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!row.href && !row.action) return <View style={style}>{children}</View>;
  return (
    <Pressable
      accessibilityRole={row.action ? "button" : "link"}
      disabled={!!busy}
      onPress={() => onRowPress(row)}
      style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}
    >
      {children}
    </Pressable>
  );
}

function ListRow({ row, ...actions }: Actions & { row: Row }) {
  const c = useColors();
  return (
    <Target
      row={row}
      {...actions}
      style={{
        minHeight: 48,
        paddingHorizontal: 12,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Label kind="card">{row.title}</Label>
        {row.detail && <Label kind="secondary">{row.detail}</Label>}
        {row.meta && <Label kind="secondary">{row.meta}</Label>}
      </View>
      {row.action ? (
        <Label
          kind="card"
          style={{ flexShrink: 1, borderRadius: 12, padding: 8, backgroundColor: c.selected }}
        >
          {row.action.label}
        </Label>
      ) : (
        row.href && <Icon name="ChevronRight" color={c.muted} size={16} />
      )}
    </Target>
  );
}

function Upcoming({ rows, ...actions }: Actions & { rows: Row[] }) {
  const c = useColors();
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      {rows.map((row) =>
        row.primary ? (
          <View key={row.id} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
            <Button
              label={row.title}
              disabled={!!actions.busy}
              onPress={() => actions.onRowPress(row)}
            />
          </View>
        ) : (
          <Target
            key={row.id}
            row={row}
            {...actions}
            style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}
              >
                {row.meta && (
                  <Label kind="label" color={c.muted}>
                    {row.meta}
                  </Label>
                )}
                {row.badge && (
                  <View
                    style={{
                      alignSelf: "flex-start",
                      borderRadius: 15,
                      paddingHorizontal: 9,
                      paddingVertical: 2,
                      backgroundColor: row.badge.active ? "#ffd84b" : c.selected,
                    }}
                  >
                    <Label kind="label" color={row.badge.active ? "#001f3e" : c.ink}>
                      {row.badge.label}
                    </Label>
                  </View>
                )}
              </View>
              <Label kind="section" style={{ marginTop: 8 }}>
                {row.title}
              </Label>
              {row.agenda?.range ? (
                <View style={{ gap: 6, marginVertical: 6 }}>
                  <Label>{row.agenda.range}</Label>
                  {!!row.agenda.location && <Label kind="secondary">{row.agenda.location}</Label>}
                </View>
              ) : (
                row.detail && <Label kind="secondary">{row.detail}</Label>
              )}
            </View>
            <View style={{ transform: [{ rotate: "135deg" }] }}>
              <Icon name="ArrowLeft" color={c.ink} size={20} />
            </View>
          </Target>
        ),
      )}
    </Card>
  );
}

function Progress({ progress }: { progress: NonNullable<Row["progress"]> }) {
  const c = useColors();
  const max = Math.max(1, progress.max);
  const percent = (value: number): `${number}%` =>
    `${Math.max(0, Math.min(100, (100 * value) / max))}%`;
  const { value, threshold } = progress;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={progress.label}
      accessibilityValue={{
        min: 0,
        max: Math.round(max),
        now: Math.round(Math.max(0, Math.min(max, value))),
        ...(progress.valueLabel && { text: progress.valueLabel }),
      }}
      style={{ height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: c.line }}
    >
      <View
        style={{
          height: 12,
          borderRadius: 6,
          width: percent(value),
          backgroundColor: threshold !== undefined && value >= threshold ? "#ffd84b" : "#94b6f0",
        }}
      />
      {threshold !== undefined && (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: percent(threshold),
            marginLeft: -1,
            width: 2,
            backgroundColor: c.ink,
          }}
        />
      )}
    </View>
  );
}

function ProgressRows({ rows, ...actions }: Actions & { rows: Row[] }) {
  const measures = rows.filter((row) => row.progress);
  return (
    <>
      {rows
        .filter((row) => !row.progress)
        .map((row) => {
          if (!row.noticeTone)
            return (
              <Card key={row.id} style={{ padding: 4 }}>
                <ListRow row={row} {...actions} />
              </Card>
            );
          const warning = row.noticeTone === "warning";
          const color = "#001f3e";
          return (
            <Target
              key={row.id}
              row={row}
              {...actions}
              style={{
                padding: 16,
                borderRadius: 14,
                backgroundColor: warning ? "#ffe279" : "#d4dff0",
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <Svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                stroke={color}
                strokeWidth={1.8}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                accessible={false}
              >
                {warning ? (
                  <Path d="M12 3 22 20H2Z M12 9v5 M12 17h.01" />
                ) : (
                  <>
                    <Circle cx={12} cy={12} r={9} />
                    <Path d="M12 11v5 M12 8h.01" />
                  </>
                )}
              </Svg>
              <Label
                style={{ flex: 1, textDecorationLine: row.href ? "underline" : "none" }}
                color={color}
              >
                {row.title}
              </Label>
            </Target>
          );
        })}
      {measures.length > 0 && (
        <Card style={{ padding: 16, gap: 16 }}>
          {measures.map((row) => (
            <View key={row.id} style={{ gap: 8 }}>
              <Label kind="card">{row.title}</Label>
              {row.progress && <Progress progress={row.progress} />}
              {row.detail && <Label kind="secondary">{row.detail}</Label>}
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function Tiles({ rows, committees, ...actions }: Actions & { rows: Row[]; committees: boolean }) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const available = width / Math.max(1, fontScale);
  const columns = committees && available >= 976 ? 3 : available >= 592 ? 2 : 1;
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
    >
      {rows.map((row) => (
        <Card
          key={row.id}
          style={{
            width: columns === 1 ? "100%" : Math.floor((width - 12 * (columns - 1)) / columns),
            padding: 0,
          }}
        >
          <Target
            row={row}
            {...actions}
            style={{
              flex: 1,
              padding: 16,
              gap: 16,
              flexDirection: committees ? "row" : "column",
              alignItems: committees ? "center" : "stretch",
            }}
          >
            {committees && row.href?.startsWith("/app/comites/") && (
              <Image
                source={{
                  uri: `${origin}/logos/committees/${row.href.slice("/app/comites/".length)}.svg`,
                }}
                contentFit="contain"
                tintColor={c.ink}
                contentPosition="left center"
                style={{ width: 88, height: 40 }}
                accessible={false}
              />
            )}
            <View style={{ gap: committees ? 2 : 8, flexShrink: 1 }}>
              <Label kind="card">{row.title}</Label>
              {row.detail && (
                <Label kind="secondary" color={committees ? c.muted : c.body}>
                  {row.detail}
                </Label>
              )}
              {row.meta && (
                <Label kind="secondary" style={{ fontSize: 12, lineHeight: 16 }}>
                  {row.meta}
                </Label>
              )}
            </View>
          </Target>
        </Card>
      ))}
    </View>
  );
}

function ChallengePreview({ row }: { row: Row }) {
  const c = useColors();
  const preview = row.challengePreview;
  if (!preview)
    return (
      <Card style={{ padding: 16 }}>
        <Label kind="card">{row.title}</Label>
        {row.meta && <Label kind="secondary">{row.meta}</Label>}
        {row.detail && <Label kind="secondary">{row.detail}</Label>}
      </Card>
    );
  const tones = { paper: "#f6f6f6", sky: "#d4dff0", yellow: "#ffd84b", orange: "#ff881b" };
  return (
    <View
      style={{
        maxWidth: "100%",
        padding: 16,
        gap: 8,
        borderColor: c.line,
        borderWidth: 1,
        backgroundColor: c.background,
        borderRadius: 20,
      }}
    >
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <View
          style={{
            borderColor: c.line,
            borderWidth: 1,
            borderRadius: 24,
            paddingVertical: 2,
            paddingHorizontal: 8,
          }}
        >
          <Label kind="label">{preview.kind}</Label>
        </View>
        <Label kind="label" color={c.muted}>
          {preview.audience}
        </Label>
        <Label kind="label" color={c.muted}>
          {preview.state}
        </Label>
        <View
          style={{
            backgroundColor: tones[preview.status.tone],
            borderColor: "#b2c6e8",
            borderWidth: preview.status.tone === "paper" ? 1 : 0,
            borderRadius: 24,
            paddingHorizontal: 12,
            paddingVertical: 4,
          }}
        >
          <Label kind="label" color="#001f3e">
            {preview.status.label}
          </Label>
        </View>
      </View>
      <Label kind="card">{row.title}</Label>
      <Label kind="secondary">{preview.closing}</Label>
      <Label kind="card">{preview.prize}</Label>
      {preview.notes.map((note) => (
        <Label key={note} kind="secondary">
          {note}
        </Label>
      ))}
    </View>
  );
}

function Completed({ section }: { section: Section }) {
  const [expanded, setExpanded] = useState(false);
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={{
          alignSelf: "flex-start",
          minHeight: 44,
          alignItems: "center",
          flexDirection: "row",
          gap: 4,
        }}
      >
        <View style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}>
          <Icon name="ChevronRight" color={c.muted} size={16} />
        </View>
        <Label kind="secondary">{section.title}</Label>
      </Pressable>
      {expanded &&
        section.rows.map((row) => (
          <Label kind="secondary" key={row.id}>
            {row.title}
          </Label>
        ))}
    </View>
  );
}

function Block({
  section,
  open,
  ...actions
}: Actions & { section: Section; open: (href: string) => void }) {
  const c = useColors();
  const { id } = section;
  if (id === "done") return <Completed section={section} />;
  const headingRow =
    id === "permanencia"
      ? section.rows.find((row) => row.href === "/app/permanencia")
      : id === "games" && section.rows.length > 1
        ? section.rows.find((row) => row.href === "/app/juegos")
        : undefined;
  const header =
    section.link ??
    (headingRow?.href ? { href: headingRow.href, title: headingRow.title } : undefined);
  const rows =
    id === "tasks"
      ? [
          ...section.rows.filter((row) => row.action?.id !== "onboarding"),
          ...section.rows.filter((row) => row.action?.id === "onboarding"),
        ]
      : section.rows.filter((row) => row !== headingRow);
  let content: ReactNode;
  if (id === "next") content = <Upcoming rows={rows} {...actions} />;
  else if (id === "permanencia" || id === "goal")
    content = <ProgressRows rows={rows} {...actions} />;
  else if (id === "board" || id === "committees")
    content = <Tiles rows={rows} committees={id === "committees"} {...actions} />;
  else if (id === "games" && headingRow && rows[0]) {
    const challenge = rows[0];
    content = (
      <View style={{ gap: 12, alignItems: "flex-start" }}>
        <Label kind="label" color={c.muted}>
          {t("T-2445")}
        </Label>
        <ChallengePreview row={challenge} />
        <Button
          secondary
          label={t("T-2446")}
          disabled={!!actions.busy}
          onPress={() => actions.onRowPress(challenge)}
        />
      </View>
    );
  } else
    content = (
      <Card style={{ padding: 4, gap: 0 }}>
        {rows.map((row) => (
          <ListRow row={row} key={row.id} {...actions} />
        ))}
      </Card>
    );
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          justifyContent: "space-between",
          columnGap: 12,
        }}
      >
        {section.title && <Label kind="section">{section.title}</Label>}
        {header && (
          <Pressable accessibilityRole="link" hitSlop={8} onPress={() => open(header.href)}>
            <Label kind="secondary" color={c.ink} style={{ textDecorationLine: "underline" }}>
              {header.title}
            </Label>
          </Pressable>
        )}
      </View>
      {section.description && (
        <Label kind="label" color={c.muted}>
          {section.description}
        </Label>
      )}
      {content}
    </View>
  );
}

export function TabletHome({
  screen,
  open,
  width,
  ...actions
}: Actions & { screen: Screen; open: (href: string) => void; width: number }) {
  const { fontScale } = useWindowDimensions();
  const next = screen.sections.find((section) => section.id === "next");
  const tasks = screen.sections.find((section) => section.id === "tasks");
  const paired = next && tasks && width >= 840 * Math.max(1, fontScale);
  return (
    <View style={{ gap: 32 }}>
      {screen.home && <MemberHomeHeader desktop screen={screen} home={screen.home} open={open} />}
      {paired && (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 28 }}>
          <View style={{ flex: 1.2, minWidth: 0 }}>
            <Block section={next} open={open} {...actions} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Block section={tasks} open={open} {...actions} />
          </View>
        </View>
      )}
      {screen.sections
        .filter((s) => !paired || (s !== next && s !== tasks))
        .map((section) => (
          <Block key={section.id} section={section} open={open} {...actions} />
        ))}
    </View>
  );
}
