import { useEffect, useRef } from "react";
import { FlatList, Modal, Pressable, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Row, Section } from "../api";
import { t, tList } from "../copy";
import { Icon } from "../Icon";
import { PrivateImage } from "../Media";
import { allOrientations, isTabletDevice } from "../tabletDevice";
import { Button, Label, useColors } from "../theme";

type ViewerProps = {
  url: string;
  rows: Row[];
  current: number;
  close: () => void;
  choose: (path: string) => void;
};

export function PhotoViewer({
  sections,
  ...props
}: Pick<ViewerProps, "url" | "close" | "choose"> & { sections: Section[] }) {
  const rows = sections.flatMap((section) =>
    section.rows.filter((row) => row.href?.startsWith("/api/fotos/")),
  );
  const current = rows.findIndex((row) => row.href === props.url);
  const Viewer = isTabletDevice ? TabletPhotoViewer : PhonePhotoViewer;
  return <Viewer {...props} rows={rows} current={current} />;
}

function PhonePhotoViewer({ url, rows, current, close, choose }: ViewerProps) {
  const c = useColors();
  const [previousLabel, nextLabel] = tList("T-258");
  const item = rows[current];
  const previous = rows[current - 1]?.href;
  const following = rows[current + 1]?.href;
  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, padding: 16, gap: 12, backgroundColor: c.background }}>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <PrivateImage key={url} path={`${url}?w=1600`} label={item?.title ?? ""} full />
        </View>
        <Label kind="secondary">{item?.title}</Label>
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
          <Button
            label={previousLabel}
            disabled={!previous}
            secondary
            onPress={() => previous && choose(previous)}
          />
          <Button label={t("T-3298")} secondary onPress={close} />
          <Button
            label={nextLabel}
            secondary
            disabled={!following}
            onPress={() => following && choose(following)}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function TabletPhotoViewer({ url, rows, current, close, choose }: ViewerProps) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const [previousLabel, nextLabel] = tList("T-258");
  const item = rows[current];
  const withStrip = height / Math.max(1, fontScale) >= 480 && rows.length > 1;
  const inset = width < 600 ? 12 : 24;
  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={close}
      supportedOrientations={allOrientations}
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
            <StepButton
              label={previousLabel}
              target={rows[current - 1]?.href}
              choose={choose}
              back
            />
            {withStrip && <PhotoStrip rows={rows} current={current} choose={choose} />}
            <StepButton label={nextLabel} target={rows[current + 1]?.href} choose={choose} />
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

function PhotoStrip({ rows, current, choose }: Pick<ViewerProps, "rows" | "current" | "choose">) {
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
