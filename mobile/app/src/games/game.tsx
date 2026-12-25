import type { TodayColor } from "@domain/participation/color-types";
import type { TodayGame2048 } from "@domain/participation/game2048-types";
import type { TodayPanal } from "@domain/participation/panal-types";
import type { TodaySudoku } from "@domain/participation/sudoku-types";
import type { TodayWordle } from "@domain/participation/wordle-types";
import { useIsFocused } from "@react-navigation/native";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";
import { ApiError, request } from "../api";
import { t } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { desktopPageWidth } from "../tabletLayout";
import { Background, Label as BrandLabel, useColors } from "../theme";

interface GameDays {
  wordle: TodayWordle;
  panal: TodayPanal;
  "2048": TodayGame2048;
  sudoku: TodaySudoku;
  color: TodayColor;
}
export type GameSlug = keyof GameDays;
export type GameProps = { onSessionExpired: () => void; accountKey: string };

export function useGame<G extends GameSlug>(game: G, onSessionExpired: () => void) {
  const focused = useIsFocused();
  const [day, setDay] = useState<GameDays[G] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const locked = useRef(false);
  const read = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const expired = useRef(onSessionExpired);
  expired.current = onSessionExpired;
  const path = `/api/mobile/games/${game}`;

  function failure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) expired.current();
    else setMessage(error instanceof ApiError ? error.message : t("T-2662"));
  }

  const refresh = useCallback(async () => {
    if (locked.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    try {
      const next = await request<GameDays[G]>(path, { signal: controller.signal });
      if (alive.current && !controller.signal.aborted) {
        setDay(next);
        setRetry(null);
        setMessage("");
      }
    } catch (error) {
      if (alive.current && !controller.signal.aborted) {
        if (error instanceof ApiError && error.status === 401) expired.current();
        else setMessage(error instanceof ApiError ? error.message : t("T-033"));
      }
    } finally {
      if (alive.current && !controller.signal.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      read.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!focused) return;
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      read.current?.abort();
      subscription.remove();
    };
  }, [focused, refresh]);

  const nextDay = day?.nextAvailableAt;
  useEffect(() => {
    if (!nextDay || !focused) return;
    const timer = setTimeout(
      refresh,
      Math.min(2_147_483_647, Math.max(1000, Date.parse(nextDay) - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [focused, refresh, nextDay]);

  function send<R>(command: string, input: object, apply: (result: R) => void) {
    if (locked.current) return;
    locked.current = true;
    read.current?.abort();
    setLoading(false);
    setBusy(true);
    setRetry(null);
    setMessage("");
    void request<R>(path, { method: "POST", body: { command, input } })
      .then((result) => {
        if (alive.current) apply(result);
      })
      .catch((error: unknown) => {
        if (!alive.current) return;
        failure(error);
        // Ante respuesta incierta se conserva el comando entero, incluido el UUID original.
        if (!(error instanceof ApiError) || error.status >= 500)
          setRetry(() => () => send(command, input, apply));
      })
      .finally(() => {
        locked.current = false;
        if (alive.current) setBusy(false);
      });
  }
  return { day, setDay, busy, loading, message, setMessage, retry, refresh, send };
}

type StageState = Pick<
  ReturnType<typeof useGame<GameSlug>>,
  "day" | "busy" | "loading" | "message" | "refresh" | "retry"
>;

export function Stage({
  title,
  description,
  controller,
  children,
}: {
  title: string;
  description: string;
  controller: StageState;
  children?: ReactNode;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const tablet = isTabletDevice;
  const refreshButton = !!controller.day && (
    <Button
      small
      label={t("T-1256")}
      onPress={controller.refresh}
      disabled={controller.busy || controller.loading}
    />
  );
  return (
    <Background enabled={tablet} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={tablet}
        style={tablet ? undefined : { backgroundColor: colors.background }}
        refreshControl={
          <RefreshControl
            refreshing={controller.loading && !!controller.day}
            onRefresh={controller.refresh}
          />
        }
        contentContainerStyle={[
          styles.scroll,
          tablet && { paddingHorizontal: width >= 720 ? 28 : 16, paddingTop: 24 },
        ]}
      >
        <View style={[styles.stage, tablet && { maxWidth: desktopPageWidth, gap: 18 }]}>
          {tablet ? (
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 14 }}
            >
              <View style={{ flexGrow: 1, flexBasis: 240, gap: 6 }}>
                <Label variant="title">{title}</Label>
                <Label muted>{description}</Label>
              </View>
              {refreshButton}
            </View>
          ) : (
            <>
              <Label variant="title">{title}</Label>
              <Label muted>{description}</Label>
            </>
          )}
          {controller.loading && !controller.day && <ActivityIndicator color={colors.action} />}
          {children}
          {!controller.loading && !controller.day && (
            <Button label={t("T-230")} onPress={controller.refresh} />
          )}
          {!tablet && refreshButton}
        </View>
      </ScrollView>
      {(controller.message || controller.retry) && (
        <View
          style={{
            paddingVertical: 10,
            paddingHorizontal: 18,
            borderTopWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            gap: 8,
          }}
        >
          {!!controller.message && (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{ color: colors.ink, fontFamily: "Jakarta", fontSize: 16 }}
            >
              {controller.message}
            </Text>
          )}
          {controller.retry && (
            <Button label={t("T-2663")} onPress={controller.retry} disabled={controller.busy} />
          )}
        </View>
      )}
    </Background>
  );
}

/** El tablero y su panel de juego comparten el scroll. Una ventana estrecha apila ambos sin remontar la partida. */
export function GameWorkspace({
  board,
  children,
  keyboard = false,
}: {
  board: ReactNode;
  children: ReactNode;
  keyboard?: boolean;
}) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const [space, setSpace] = useState(width);
  if (!isTabletDevice)
    return (
      <>
        {board}
        {children}
      </>
    );
  const wide = space >= (keyboard ? 1010 : 760) && fontScale <= 1.35;
  return (
    <View
      onLayout={(event) => setSpace(event.nativeEvent.layout.width)}
      style={{
        flexDirection: wide ? "row" : "column",
        alignItems: wide ? "flex-start" : "stretch",
        gap: 18,
      }}
    >
      <View
        style={[
          styles.gameBoard,
          { backgroundColor: c.surface, borderColor: c.line },
          wide && { flex: keyboard ? 1 : 1.2 },
        ]}
      >
        {board}
      </View>
      <View
        style={[
          styles.gameControls,
          { backgroundColor: c.panel, borderColor: c.line },
          wide && { flex: 1 },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

export function Label({
  children,
  variant,
  muted,
  style,
}: {
  children: ReactNode;
  variant?: "title" | "heading";
  muted?: boolean;
  style?: TextStyle;
}) {
  return (
    <BrandLabel
      kind={variant === "title" ? "title" : variant ? "section" : muted ? "secondary" : "body"}
      style={style}
    >
      {children}
    </BrandLabel>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  small,
  selected,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  small?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? {} : { selected }) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor:
            small && !selected ? (isTabletDevice ? colors.selected : colors.panel) : colors.action,
          opacity: disabled ? 0.5 : pressed ? 0.76 : 1,
        },
      ]}
    >
      <Text
        style={{
          textAlign: "center",
          fontFamily: "Jakarta600",
          color: small && !selected ? colors.ink : colors.onAction,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Input({
  label,
  value,
  setValue,
  submit,
  disabled,
}: {
  label: string;
  value: string;
  setValue: (v: string) => void;
  submit: () => void;
  disabled: boolean;
}) {
  const colors = useColors();
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={colors.muted}
      style={[
        styles.input,
        { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line },
      ]}
      autoCorrect={false}
      spellCheck={false}
      autoCapitalize="characters"
      autoComplete="off"
      returnKeyType="done"
      editable={!disabled}
      value={value}
      onChangeText={setValue}
      onSubmitEditing={submit}
    />
  );
}

export function reward(n: number) {
  return t(n === 1 ? "T-3478" : "T-3479", { n });
}

export const styles = StyleSheet.create({
  gameBoard: { gap: 14, borderRadius: 20, borderWidth: 1, padding: 18, minWidth: 0 },
  gameControls: { gap: 12, borderRadius: 20, borderWidth: 1, padding: 18, minWidth: 0 },
  scroll: { flexGrow: 1, alignItems: "center", paddingHorizontal: 16, paddingVertical: 18 },
  stage: { width: "100%", maxWidth: 720, gap: 14, paddingBottom: 24 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  input: {
    minHeight: 48,
    fontSize: 18,
    fontWeight: "600",
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  board: { width: "100%", alignSelf: "center", maxWidth: 460, gap: 4 },
  gridRow: { flexDirection: "row", gap: 4 },
});
