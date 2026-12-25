import { type ReactNode, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { t } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { tabletPageWidth } from "../tabletLayout";
import { Background, Label, useColors } from "../theme";
import type { GameSlug, useGame } from "./useGame";

type StageState = Pick<
  ReturnType<typeof useGame<GameSlug>>,
  "day" | "busy" | "loading" | "message" | "refresh" | "retry"
>;

function StageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action: ReactNode;
}) {
  const heading = (
    <>
      <Label kind="title">{title}</Label>
      <Label kind="secondary">{description}</Label>
    </>
  );
  if (!isTabletDevice) return heading;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 14 }}>
      <View style={{ flexGrow: 1, flexBasis: 240, gap: 6 }}>{heading}</View>
      {action}
    </View>
  );
}

function StageMessage({ controller: { message, retry, busy } }: { controller: StageState }) {
  const colors = useColors();
  if (!message && !retry) return null;
  return (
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
      {!!message && (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: colors.ink, fontFamily: "Jakarta", fontSize: 16 }}
        >
          {message}
        </Text>
      )}
      {retry && <Button label={t("T-2663")} onPress={retry} disabled={busy} />}
    </View>
  );
}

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
  const { day, loading, refresh } = controller;
  const refreshButton = !!day && (
    <Button small label={t("T-1256")} onPress={refresh} disabled={controller.busy || loading} />
  );
  return (
    <Background enabled={tablet} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={tablet}
        style={tablet ? undefined : { backgroundColor: colors.background }}
        refreshControl={<RefreshControl refreshing={loading && !!day} onRefresh={refresh} />}
        contentContainerStyle={[
          styles.scroll,
          tablet && { paddingHorizontal: width >= 720 ? 28 : 16, paddingTop: 24 },
        ]}
      >
        <View style={[styles.stage, tablet && { maxWidth: tabletPageWidth, gap: 18 }]}>
          <StageHeader title={title} description={description} action={refreshButton} />
          {loading && !day && <ActivityIndicator color={colors.action} />}
          {children}
          {!loading && !day && <Button label={t("T-230")} onPress={refresh} />}
          {!tablet && refreshButton}
        </View>
      </ScrollView>
      <StageMessage controller={controller} />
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
  const colors = useColors();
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
          { backgroundColor: colors.surface, borderColor: colors.line },
          wide && { flex: keyboard ? 1 : 1.2 },
        ]}
      >
        {board}
      </View>
      <View
        style={[
          styles.gameControls,
          { backgroundColor: colors.panel, borderColor: colors.line },
          wide && { flex: 1 },
        ]}
      >
        {children}
      </View>
    </View>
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
  const quiet = small && !selected;
  const quietBackground = isTabletDevice ? colors.selected : colors.panel;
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
          backgroundColor: quiet ? quietBackground : colors.action,
          opacity: disabled ? 0.5 : pressed ? 0.76 : 1,
        },
      ]}
    >
      <Text
        style={{
          textAlign: "center",
          fontFamily: "Jakarta600",
          color: quiet ? colors.ink : colors.onAction,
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
