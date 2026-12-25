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

export function CommandSheet({
  title,
  context,
  children,
  actions,
  close,
}: {
  title: string;
  context?: string;
  children: ReactNode;
  actions: ReactNode;
  close: () => void;
}) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const inset = width < 600 ? 14 : 30;
  const paired = Math.min(width - inset * 2, 736) / Math.max(fontScale, 1) >= 500;
  const [availableHeight, setAvailableHeight] = useState(height);
  const pinActions = paired && availableHeight / Math.max(1, fontScale) >= 310;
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
            isTabletDevice && { alignItems: "center", justifyContent: "center", padding: inset },
          ]}
          behavior={Platform.OS === "ios" ? "padding" : isTabletDevice ? "height" : undefined}
        >
          {isTabletDevice ? (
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
          ) : (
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
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
