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
import { acceptsImage, imageSource, type Row } from "./api";
import { t, tList } from "./copy";
import { Icon } from "./Icon";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

const isLogo = (path: string) => path.startsWith("/logos/committees/");
const avatarSize = { width: 48, height: 48, borderRadius: 24 };
function pictureSize(path: string, full: boolean, thumbnail: boolean) {
  const logo = isLogo(path);
  return {
    width: logo ? 108 : "100%",
    height: full || thumbnail ? "100%" : logo ? 48 : 180,
    borderRadius: logo || thumbnail ? 0 : 12,
  } as const;
}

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
  const logo = isLogo(path);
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
  if (failed === path)
    return avatar ? null : (
      <Label kind="secondary" color={onDarkCanvas ? "#dae5f2" : undefined}>
        {label}
      </Label>
    );
  if (loaded?.path !== path)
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
      style={avatar ? avatarSize : pictureSize(path, full, thumbnail)}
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
      if (!acceptsImage(candidate.mimeType, candidate.fileSize)) {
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
  const [previous, next] = tList("T-258");
  const item = rows[current];
  const withStrip = height / Math.max(1, fontScale) >= 480 && rows.length > 1;
  const inset = width < 600 ? 12 : 24;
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
            <StepButton label={previous} target={rows[current - 1]?.href} choose={choose} back />
            {withStrip && <PhotoStrip rows={rows} current={current} choose={choose} />}
            <StepButton label={next} target={rows[current + 1]?.href} choose={choose} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function StepButton({
  label,
  target,
  choose,
  back = false,
}: {
  label: string;
  target: string | undefined;
  choose: (path: string) => void;
  back?: boolean;
}) {
  const c = useColors();
  return (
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
}

function PhotoStrip({
  rows,
  current,
  choose,
}: {
  rows: Row[];
  current: number;
  choose: (path: string) => void;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const step = width < 600 ? 62 : 82;
  const strip = useRef<FlatList<Row>>(null);
  useEffect(() => {
    if (current >= 0)
      strip.current?.scrollToIndex({ index: current, viewPosition: 0.5, animated: false });
  }, [current]);
  return (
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
            {photo.image && <PrivateImage path={photo.image} thumbnail label={photo.title} />}
          </View>
        </Pressable>
      )}
    />
  );
}
