import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, useWindowDimensions } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { desktopPageWidth, isTabletWindow } from "../tabletLayout";
import { Button, ErrorText } from "../theme";
import { MatchDetail } from "./MatchDetail";
import { MatchList } from "./MatchList";
import { useSportsFeed } from "./useSportsFeed";

export function SportsScreen({
  id,
  focused,
  open,
  sync,
}: {
  id?: string;
  focused: boolean;
  open: (p: string) => void;
  sync: () => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const [viewport, setViewport] = useState(width);
  const tabletWindow = isTabletWindow(viewport, height, isTabletDevice);
  const wide = tabletWindow && viewport >= 840 && fontScale <= 1.35;
  const feed = useSportsFeed(id, focused, sync);
  const { items, match, message, refresh } = feed;
  const empty = !match && !items;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={isTabletDevice}
      onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
      contentContainerStyle={{
        padding: tabletWindow ? 28 : 20,
        gap: 16,
        maxWidth: tabletWindow ? desktopPageWidth : 720,
        width: "100%",
        alignSelf: "center",
        paddingBottom: 42,
      }}
      refreshControl={<RefreshControl refreshing={feed.refreshing} onRefresh={refresh} />}
    >
      {(!isTabletDevice || !feed.editor) && <ErrorText text={message} />}
      {empty && message && <Button secondary label={tList("T-5227")[2]} onPress={refresh} />}
      {empty && !message && <ActivityIndicator accessibilityLabel={t("T-3020")} />}
      {!id && items && <MatchList matches={items} wide={wide} open={open} />}
      {match && <MatchDetail match={match} feed={feed} wide={wide} />}
    </ScrollView>
  );
}
