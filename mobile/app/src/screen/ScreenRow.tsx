import { ActivityIndicator, Pressable, useWindowDimensions, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import type { Row } from "../api";
import { Emblem } from "../Emblem";
import { Icon } from "../Icon";
import { LoanReminderButton } from "../logistics/LoanReminderButton";
import { Markdown } from "../Markdown";
import { PrivateImage } from "../Media";
import { FieldTimer } from "../operations/FieldTimer";
import { brand, Label, Pill, useColors } from "../theme";
import type { RowLine } from "./lines";
import type { ScreenActions } from "./useScreenActions";

const featuredTones = {
  surface: "#0b3158",
  meta: brand.blueSoft,
  title: brand.paper,
  detail: brand.sky,
  action: "#fff",
  icon: "#fff",
};
type Tones = typeof featuredTones;

function useTones(featured: boolean): Tones {
  const c = useColors();
  if (featured) return featuredTones;
  return {
    surface: c.surface,
    meta: c.muted,
    title: c.ink,
    detail: c.muted,
    action: c.action,
    icon: c.muted,
  };
}

const isOnboarding = (row: Row) => row.action?.id === "onboarding";

/** Las filas seguidas de una sección forman una sola tarjeta; las de la agenda van sueltas. */
function rowStyle({ row, section, first, last }: RowLine, surface: string, border: string) {
  const alone = section.id === "agenda";
  const opensCard = first || alone;
  const closesCard = last || alone;
  const top = opensCard ? 18 : 0;
  const bottom = closesCard ? 18 : 0;
  return {
    backgroundColor: surface,
    paddingTop: row.primary ? 0 : 16,
    paddingBottom: 16,
    paddingHorizontal: 18,
    marginBottom: closesCard ? 14 : 0,
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: bottom,
    borderBottomRightRadius: bottom,
    borderBottomWidth: closesCard || section.id === "next" || isOnboarding(row) ? 0 : 1,
    borderBottomColor: border,
    gap: 8,
  };
}

/** Una fila del servidor. */
export function ScreenRow({
  line,
  reader,
  focused,
  actions,
}: {
  line: RowLine;
  reader: boolean;
  focused: boolean;
  actions: ScreenActions;
}) {
  const c = useColors();
  const { row } = line;
  const { busy, pressRow } = actions;
  const tones = useTones(line.section.style === "feature");
  const onboarding = isOnboarding(row);
  const style = rowStyle(line, tones.surface, c.line);
  const press = () => pressRow(row);
  if (row.primary || onboarding)
    return (
      <View style={style}>
        {onboarding && <Label kind="card">{row.title}</Label>}
        <RowButton row={row} onboarding={onboarding} disabled={!!busy} onPress={press} />
      </View>
    );

  const interactive = !!row.action || !!row.href;
  const content = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {row.emblem && <Emblem emblem={row.emblem} />}
        {row.avatar && row.image && <PrivateImage path={row.image} label={row.title} avatar />}
        <RowText row={row} tones={tones} titleKind={reader && !interactive ? "body" : "card"} />
        {busy && busy === row.action?.id ? (
          <ActivityIndicator color={c.action} />
        ) : (
          interactive && <Icon name="ChevronRight" color={tones.icon} />
        )}
      </View>
      <RowExtras row={row} focused={focused} open={actions.activate} />
    </>
  );
  if (!interactive) return <View style={style}>{content}</View>;
  return (
    <Pressable
      disabled={!!busy}
      accessibilityRole={row.action ? "button" : "link"}
      onPress={press}
      style={({ pressed }) => [style, { opacity: pressed ? 0.77 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

/** Lo que la fila lleva debajo del texto: imagen, tiempo, recordatorio, contenido y código. */
function RowExtras({
  row,
  focused,
  open,
}: {
  row: Row;
  focused: boolean;
  open: ScreenActions["activate"];
}) {
  return (
    <>
      {!row.avatar && row.image && <PrivateImage path={row.image} label={row.title} />}
      {row.timer && focused && <FieldTimer timer={row.timer} />}
      {row.loanReminder && focused && <LoanReminderButton id={row.id} {...row.loanReminder} />}
      {row.markdown && <Markdown source={row.markdown} open={open} />}
      {row.qr && <RowQr value={row.qr} label={row.title} />}
    </>
  );
}

function RowButton({
  row,
  onboarding,
  disabled,
  onPress,
}: {
  row: Row;
  onboarding: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const label = (onboarding && row.action?.label) || row.title;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={onboarding ? `${row.title}. ${label}` : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 16,
        borderRadius: 14,
        backgroundColor: onboarding ? c.subtle : c.action,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Label kind="card" color={onboarding ? c.ink : c.onAction}>
        {label}
      </Label>
    </Pressable>
  );
}

function RowText({
  row,
  tones,
  titleKind,
}: {
  row: Row;
  tones: Tones;
  titleKind: "body" | "card";
}) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      {row.meta && (
        <Label kind="label" color={tones.meta}>
          {row.meta}
        </Label>
      )}
      {row.badge && <RowBadge {...row.badge} />}
      {!!row.title && (
        <Label kind={titleKind} color={tones.title}>
          {row.title}
        </Label>
      )}
      {row.detail && (
        <Label selectable={row.id === "url"} color={tones.detail} kind="secondary">
          {row.detail}
        </Label>
      )}
      {row.action && row.title !== row.action.label && (
        <Label kind="card" color={tones.action}>
          {row.action.label}
        </Label>
      )}
    </View>
  );
}

function RowBadge({ label, active }: { label: string; active: boolean }) {
  const c = useColors();
  return (
    <Pill
      color={active ? brand.navy : c.ink}
      style={{
        borderRadius: 8,
        paddingVertical: 3,
        paddingHorizontal: 8,
        backgroundColor: active ? "#ffd64a" : c.selected,
      }}
    >
      {label}
    </Pill>
  );
}

function RowQr({ value, label }: { value: string; label: string }) {
  const { width } = useWindowDimensions();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ alignSelf: "center", padding: 16, backgroundColor: "white", marginVertical: 12 }}
    >
      <QRCode value={value} size={Math.min(220, width - 112)} />
    </View>
  );
}
