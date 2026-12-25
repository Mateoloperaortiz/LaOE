import { LinearGradient } from "expo-linear-gradient";
import { createContext, useContext } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type TextProps,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";

/** Los colores de la marca que no cambian con el tema. */
export const brand = {
  navy: "#001f3e",
  blue: "#94b6f0",
  sky: "#d4dff0",
  yellow: "#ffd84b",
  orange: "#ff881b",
  paper: "#f6f6f6",
  yellowSoft: "#ffe279",
  orangeSoft: "#eba15e",
  blueSoft: "#b2c6e8",
};

export const ThemeOverride = createContext<"light" | "dark" | null>(null);
const light = {
  dark: false,
  background: "#f6f6f6",
  surface: "#ffffff",
  subtle: "#f1f3f6",
  panel: "#fafbfc",
  ink: "#001f3e",
  body: "#212121",
  muted: "#5a6473",
  action: "#001f3e",
  onAction: "#f6f6f6",
  selected: "#e6edf8",
  line: "#e4e8ee",
  error: "#b42318",
  errorBg: "#fdecea",
  gradient: ["#dce6f4", "#edf1f6", "#f6f6f6", "#f5f2ea"] as const,
};
const dark = {
  dark: true,
  background: "#001f3e",
  surface: "#0a2a4c",
  subtle: "#16365a",
  panel: "#07264a",
  ink: "#f6f6f6",
  body: "#f6f6f6",
  muted: "#b4c1d2",
  action: "#94b6f0",
  onAction: "#001f3e",
  selected: "#16365a",
  line: "#24456a",
  error: "#ffb4ab",
  errorBg: "#4a1a1f",
  gradient: ["#0b3158", "#062747", "#001f3e", "#0a233a"] as const,
};
export function useColors() {
  return useContext(ThemeOverride) === "dark" ? dark : light;
}
export type Colors = ReturnType<typeof useColors>;
export function Background({
  children,
  enabled = true,
  style,
  ...props
}: ViewProps & { enabled?: boolean }) {
  const colors = useColors();
  return (
    <View {...props} style={[{ flex: 1 }, style]}>
      {enabled && (
        <LinearGradient
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          locations={[0, 0.3, 0.62, 1]}
          colors={colors.gradient}
        />
      )}
      {children}
    </View>
  );
}
const sizes = {
  title: [28, 34],
  section: [20, 26],
  body: [16, 24],
  secondary: [14, 20],
  card: [16, 22],
  label: [12, 16],
  meta: [12, 16],
};
type Kind = keyof typeof sizes;
export function Label({
  kind = "body",
  color,
  ...props
}: TextProps & { kind?: Kind; color?: string }) {
  const c = useColors();
  const muted = kind === "secondary" || kind === "meta";
  const bold = kind !== "body" && kind !== "secondary";
  const [fontSize, lineHeight] = sizes[kind];
  return (
    <Text
      {...props}
      accessibilityRole={
        props.accessibilityRole ?? (kind === "title" || kind === "section" ? "header" : undefined)
      }
      style={[
        {
          color: color ?? (muted ? c.muted : c.ink),
          fontSize,
          lineHeight,
          fontFamily: bold ? "Jakarta600" : "Jakarta",
        },
        props.style,
      ]}
    />
  );
}
/** Lo que comparten los campos de texto; cada uno pone su alto y su relleno. */
export function useInputStyle() {
  const c = useColors();
  return {
    fontFamily: "Jakarta",
    fontSize: 16,
    color: c.body,
    backgroundColor: c.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
  };
}
/** Una etiqueta corta sobre un fondo de color; `style` pone el fondo, el borde y el relleno. */
export function Pill({
  color,
  style,
  children,
}: Pick<TextProps, "children"> & { color?: string; style: ViewStyle }) {
  return (
    <View style={{ alignSelf: "flex-start", ...style }}>
      <Label kind="label" color={color}>
        {children}
      </Label>
    </View>
  );
}
export function Card({ style, ...props }: ViewProps) {
  const c = useColors();
  return (
    <View
      {...props}
      style={[
        {
          backgroundColor: c.surface,
          borderWidth: c.dark ? 1 : 0,
          borderColor: c.line,
          borderRadius: 20,
          padding: 20,
          gap: 12,
          boxShadow: c.dark ? undefined : "0 5px 14px rgba(0,31,62,.06)",
        },
        style,
      ]}
    />
  );
}
export function Button({
  label,
  onPress,
  secondary = false,
  disabled = false,
  busy = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      style={({ pressed }) => ({
        minHeight: 48,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 10,
        paddingHorizontal: 16,
        gap: 8,
        flexDirection: "row",
        backgroundColor: secondary ? c.selected : c.action,
        opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
      })}
    >
      {busy && <ActivityIndicator color={secondary ? c.action : c.onAction} />}
      <Label
        kind="card"
        color={secondary ? c.action : c.onAction}
        style={{ textAlign: "center", flexShrink: 1 }}
      >
        {label}
      </Label>
    </Pressable>
  );
}
export function ErrorText({ text }: { text: string | null }) {
  const c = useColors();
  return text ? (
    <View style={{ padding: 12, borderRadius: 12, backgroundColor: c.errorBg }}>
      <Label accessibilityRole="alert" accessibilityLiveRegion="polite" color={c.error}>
        {text}
      </Label>
    </View>
  ) : null;
}
