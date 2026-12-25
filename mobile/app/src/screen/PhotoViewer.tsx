import { Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Section } from "../api";
import { t, tList } from "../copy";
import { PrivateImage, TabletPhotoViewer } from "../Media";
import { isTabletDevice } from "../tabletDevice";
import { Button, Label, useColors } from "../theme";

export function PhotoViewer({
  url,
  sections,
  close,
  choose,
}: {
  url: string;
  sections: Section[];
  close: () => void;
  choose: (p: string) => void;
}) {
  const rows = sections.flatMap((section) =>
    section.rows.filter((row) => row.href?.startsWith("/api/fotos/")),
  );
  const current = rows.findIndex((row) => row.href === url);
  const item = rows[current];
  const previous = rows[current - 1]?.href;
  const following = rows[current + 1]?.href;
  const [prev, next] = tList("T-258");
  const c = useColors();
  if (isTabletDevice)
    return (
      <TabletPhotoViewer url={url} rows={rows} current={current} close={close} choose={choose} />
    );
  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, padding: 16, gap: 12, backgroundColor: c.background }}>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <PrivateImage key={url} path={`${url}?w=1600`} label={item?.title ?? ""} full />
        </View>
        <Label kind="secondary">{item?.title}</Label>
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
          <Button
            label={prev}
            disabled={!previous}
            secondary
            onPress={() => previous && choose(previous)}
          />
          <Button label={t("T-3298")} secondary onPress={close} />
          <Button
            label={next}
            secondary
            disabled={!following}
            onPress={() => following && choose(following)}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
