import { Image, type ImageSource } from "expo-image";
import { type ImagePickerAsset, launchImageLibraryAsync } from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { imageSource, type Row } from "./api";
import { t, tList } from "./copy";
import { Icon } from "./Icon";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

export function PrivateImage({
  path,
  label,
  full = false,
  avatar = false,
  thumbnail = false,
  onDarkCanvas = false,
}: {
  path: string;
  label: string;
  full?: boolean;
  avatar?: boolean;
  thumbnail?: boolean;
  onDarkCanvas?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ path: string; source: ImageSource } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const c = useColors();
  const logo = path.startsWith("/logos/committees/");
  useEffect(() => {
    const controller = new AbortController();
    setFailed(null);
    imageSource(path, controller.signal)
      .then((source) => {
        if (!controller.signal.aborted) setLoaded({ path, source });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(path);
      });
    return () => controller.abort();
  }, [path]);
  if (failed === path && avatar) return null;
  if (failed === path)
    return (
      <Label kind="secondary" color={onDarkCanvas ? "#dae5f2" : undefined}>
        {label}
      </Label>
    );
  if (!loaded || loaded.path !== path)
    return (
      <ActivityIndicator
        accessibilityLabel={t("T-3020")}
        color={onDarkCanvas ? "#ffffff" : c.action}
      />
    );
  return (
    <Image
      source={loaded.source}
      recyclingKey={path}
      accessibilityLabel={label}
      accessible={!avatar && !thumbnail}
      cachePolicy={logo ? "memory" : "none"}
      onError={() => setFailed(path)}
      contentFit={avatar || thumbnail ? "cover" : "contain"}
      contentPosition={logo ? "left" : "center"}
      tintColor={logo ? c.ink : undefined}
      style={{
        width: avatar ? 48 : logo ? 108 : "100%",
        height: avatar ? 48 : full || thumbnail ? "100%" : logo ? 48 : 180,
        borderRadius: avatar ? 24 : logo || thumbnail ? 0 : 12,
      }}
    />
  );
}
export function PhotoField({
  asset,
  choose,
  disabled,
}: {
  asset?: ImagePickerAsset;
  choose: (a: ImagePickerAsset) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  async function pick() {
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (result.canceled) return;
      const candidate = result.assets[0];
      if (
        (candidate.fileSize !== undefined &&
          (candidate.fileSize < 5120 || candidate.fileSize > 5 * 1024 * 1024)) ||
        (candidate.mimeType &&
          !["image/jpeg", "image/png", "image/webp"].includes(candidate.mimeType))
      ) {
        setError(t("T-419"));
        return;
      }
      setError(null);
      choose(candidate);
    } catch {
      setError(t("T-363"));
    }
  }
  const preview = asset && (
    <Image
      source={asset.uri}
      accessible
      accessibilityLabel={t("T-1625")}
      style={{ width: 96, height: 96, borderRadius: 48 }}
    />
  );
  const controls = (
    <>
      <Label kind="secondary">{t("T-408")}</Label>
      <Button secondary disabled={disabled} label={t(asset ? "T-1622" : "T-1621")} onPress={pick} />
      <ErrorText text={error} />
    </>
  );
  return isTabletDevice ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
      {preview}
      <View
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: 220, gap: 8, alignItems: "flex-start" }}
      >
        {controls}
      </View>
    </View>
  ) : (
    <View style={{ gap: 8 }}>
      {preview}
      {controls}
    </View>
  );
}

export function TabletPhotoViewer({
  url,
  rows,
  current,
  close,
  choose,
}: {
  url: string;
  rows: Row[];
  current: number;
  close: () => void;
  choose: (path: string) => void;
}) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const strip = useRef<FlatList<Row>>(null);
  const [previous, next] = tList("T-258");
  const item = rows[current];
  const withStrip = height / Math.max(1, fontScale) >= 480 && rows.length > 1;
  const step = width < 600 ? 62 : 82;
  const inset = width < 600 ? 12 : 24;
  useEffect(() => {
    if (withStrip && current >= 0)
      strip.current?.scrollToIndex({ index: current, viewPosition: 0.5, animated: false });
  }, [current, withStrip]);
  const direction = (label: string, back: boolean, target?: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !target }}
      disabled={!target}
      onPress={() => target && choose(target)}
      style={{
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: c.subtle,
        opacity: target ? 1 : 0.4,
      }}
    >
      <View style={back ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Icon name="ChevronRight" color={c.ink} />
      </View>
    </Pressable>
  );
  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={close}
      supportedOrientations={[
        "portrait",
        "portrait-upside-down",
        "landscape-left",
        "landscape-right",
      ]}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <View testID="tablet-photo-viewer" style={{ flex: 1 }}>
          <View
            style={{
              paddingHorizontal: inset,
              paddingVertical: 8,
              alignItems: "center",
              gap: 12,
              flexDirection: "row",
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              {current >= 0 && (
                <Label kind="secondary">
                  {current + 1} / {rows.length}
                </Label>
              )}
              {!!item?.title && (
                <Label kind="card" numberOfLines={2}>
                  {item.title}
                </Label>
              )}
            </View>
            <Button secondary label={t("T-3298")} onPress={close} />
          </View>
          <View
            style={{
              flex: 1,
              backgroundColor: "#061c31",
              padding: inset,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <PrivateImage
              key={url}
              path={`${url}?w=1600`}
              label={item?.title ?? ""}
              full
              onDarkCanvas
            />
          </View>
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "space-between",
              gap: 8,
              paddingHorizontal: inset,
              paddingVertical: 8,
            }}
          >
            {direction(previous, true, rows[current - 1]?.href)}
            {withStrip && (
              <FlatList
                ref={strip}
                horizontal
                style={{ flexGrow: 0, flexShrink: 1 }}
                data={rows}
                keyExtractor={(row) => row.id}
                showsHorizontalScrollIndicator={false}
                getItemLayout={(_, index) => ({ length: step, offset: index * step, index })}
                initialScrollIndex={Math.max(0, current)}
                initialNumToRender={12}
                renderItem={({ item: photo, index }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("T-3284", { n: index + 1 })}
                    accessibilityHint={photo.title}
                    accessibilityState={{ selected: index === current }}
                    onPress={() => photo.href && choose(photo.href)}
                    style={{
                      width: step - 6,
                      height: 48,
                      marginHorizontal: 3,
                      padding: 2,
                      borderRadius: 7,
                      borderColor: index === current ? c.action : "transparent",
                      borderWidth: 2,
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 3,
                        overflow: "hidden",
                        backgroundColor: c.subtle,
                      }}
                    >
                      {photo.image && (
                        <PrivateImage path={photo.image} thumbnail label={photo.title} />
                      )}
                    </View>
                  </Pressable>
                )}
              />
            )}
            {direction(next, false, rows[current + 1]?.href)}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
