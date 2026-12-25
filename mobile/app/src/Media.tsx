import { Image, type ImageSource } from "expo-image";
import { type ImagePickerAsset, launchImageLibraryAsync } from "expo-image-picker";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { t } from "./copy";
import { acceptsImage, imageSource } from "./files";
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
  choose: (asset: ImagePickerAsset) => void;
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
