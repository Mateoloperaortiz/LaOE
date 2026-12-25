import type { ReactNode } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Background, Label, useColors } from "./theme";

type AccessProps = {
  title: string;
  description?: string;
  context?: string;
  phoneLogo?: boolean;
  children: ReactNode;
};

export function AccessLayout({ title, description, context, phoneLogo, children }: AccessProps) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const split = width / Math.max(1, fontScale) >= 790;
  const inset = width < 600 ? 18 : 34;
  return (
    <Background>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : isTabletDevice ? "height" : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: isTabletDevice ? inset : 24,
              paddingVertical: isTabletDevice ? 24 : phoneLogo ? 32 : 24,
            }}
          >
            {isTabletDevice ? (
              <View
                testID="tablet-access"
                style={{
                  width: "100%",
                  maxWidth: split ? 970 : 590,
                  flexDirection: split ? "row" : "column",
                  overflow: "hidden",
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: c.line,
                  backgroundColor: c.surface,
                }}
              >
                <View
                  style={{
                    width: split ? "41%" : "100%",
                    padding: inset,
                    justifyContent: "space-between",
                    gap: split ? 36 : 16,
                    backgroundColor: "#001f3e",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Image
                      source={require("../assets/isotipo.png")}
                      resizeMode="contain"
                      accessible={false}
                      style={{
                        width: split ? 45 : 36,
                        height: split ? 45 : 36,
                        tintColor: "#ffffff",
                      }}
                    />
                    <Label kind="section" color="#ffffff">
                      {t("T-1660")}
                    </Label>
                  </View>
                  <View style={{ gap: 12 }}>
                    <Label
                      kind="title"
                      color="#ffffff"
                      style={{ fontSize: split ? 34 : 28, lineHeight: split ? 42 : 35 }}
                    >
                      {title}
                    </Label>
                    {description && <Label color="#dae5f2">{description}</Label>}
                    {context && (
                      <Label kind="secondary" color="#c6d5e8">
                        {context}
                      </Label>
                    )}
                  </View>
                </View>
                <View
                  style={{
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: split ? 0 : "auto",
                    justifyContent: "center",
                    gap: 18,
                    padding: inset,
                  }}
                >
                  {children}
                </View>
              </View>
            ) : (
              <View style={{ width: "100%", maxWidth: 440, gap: phoneLogo ? 18 : 16 }}>
                {phoneLogo && (
                  <Image
                    source={require("../assets/logo.png")}
                    resizeMode="contain"
                    accessibilityLabel={t("T-1660")}
                    style={{ width: 94, height: 98, tintColor: c.ink, alignSelf: "flex-start" }}
                  />
                )}
                <View style={{ gap: 6 }}>
                  <Label kind="title">{title}</Label>
                  {description && <Label color={c.muted}>{description}</Label>}
                </View>
                {children}
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Background>
  );
}
