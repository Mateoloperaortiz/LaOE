import { type ReactNode, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { isTabletDevice } from "./tabletDevice";
import { Label, useColors } from "./theme";

type SheetProps = {
  title: string;
  context?: string;
  children: ReactNode;
  actions: ReactNode;
};

const tabletInset = (width: number) => (width < 600 ? 14 : 30);

export function CommandSheet({ close, ...sheet }: SheetProps & { close: () => void }) {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const [availableHeight, setAvailableHeight] = useState(height);
  return (
    <Modal
      visible
      transparent={isTabletDevice}
      animationType={isTabletDevice ? "fade" : "slide"}
      supportedOrientations={
        isTabletDevice
          ? ["portrait", "portrait-upside-down", "landscape-left", "landscape-right"]
          : undefined
      }
      presentationStyle={isTabletDevice ? "overFullScreen" : "pageSheet"}
      onRequestClose={close}
    >
      <SafeAreaView
        accessibilityViewIsModal={isTabletDevice}
        style={{ flex: 1, backgroundColor: isTabletDevice ? "rgba(2,19,38,0.58)" : c.panel }}
      >
        <KeyboardAvoidingView
          onLayout={
            isTabletDevice
              ? (event) => setAvailableHeight(event.nativeEvent.layout.height)
              : undefined
          }
          style={[
            { flex: 1 },
            isTabletDevice && {
              alignItems: "center",
              justifyContent: "center",
              padding: tabletInset(width),
            },
          ]}
          behavior={Platform.OS === "ios" ? "padding" : isTabletDevice ? "height" : undefined}
        >
          {isTabletDevice ? (
            <TabletSheet {...sheet} availableHeight={availableHeight} />
          ) : (
            <PhoneSheet {...sheet} />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

/** Los botones quedan fijos abajo mientras quepan junto a lo que se llena; si no, se desplazan. */
function TabletSheet({
  title,
  context,
  children,
  actions,
  availableHeight,
}: SheetProps & { availableHeight: number }) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.max(1, fontScale);
  const inset = tabletInset(width);
  const paired = Math.min(width - inset * 2, 736) / scale >= 500;
  const pinActions = paired && availableHeight / scale >= 310;
  const footer = (
    <View
      style={{
        padding: inset,
        paddingVertical: 16,
        borderTopWidth: 1,
        borderColor: c.line,
        backgroundColor: c.panel,
        flexDirection: paired ? "row-reverse" : "column",
        justifyContent: "flex-start",
        flexWrap: "wrap",
        gap: 10,
      }}
    >
      {actions}
    </View>
  );
  return (
    <View
      testID="tablet-command-sheet"
      accessibilityViewIsModal
      style={{
        width: "100%",
        maxWidth: 736,
        maxHeight: "100%",
        borderRadius: 18,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        overflow: "hidden",
      }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ flexGrow: 0 }}
      >
        <View style={{ padding: inset, borderBottomWidth: 1, borderColor: c.line }}>
          {context && context !== title && (
            <Label kind="secondary" style={{ marginBottom: 4 }}>
              {context}
            </Label>
          )}
          <Label kind="title">{title}</Label>
        </View>
        <View style={{ padding: inset, gap: 24 }}>{children}</View>
        {!pinActions && footer}
      </ScrollView>
      {pinActions && footer}
    </View>
  );
}

function PhoneSheet({ title, children, actions }: SheetProps) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        padding: 24,
        gap: 20,
        width: "100%",
        maxWidth: 600,
        alignSelf: "center",
      }}
    >
      <Label kind="title">{title}</Label>
      {children}
      {actions}
    </ScrollView>
  );
}
