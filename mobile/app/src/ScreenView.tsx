import { type Ref, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { t } from "./copy";
import { CommandForm } from "./screen/CommandForm";
import { screenFrame, screenLayout } from "./screen/layout";
import { type Line, screenLines } from "./screen/lines";
import { PhotoViewer } from "./screen/PhotoViewer";
import { ScreenHeader } from "./screen/ScreenHeader";
import { ScreenLine } from "./screen/ScreenLine";
import { useLineScroll } from "./screen/useLineScroll";
import { useScreen } from "./screen/useScreen";
import { useScreenActions } from "./screen/useScreenActions";
import { TabletAgenda } from "./TabletAgenda";
import { TabletPageHeading } from "./TabletPage";
import { TabletAlbumEnd } from "./TabletPhotos";
import { desktopPageWidth } from "./tabletLayout";
import { Button, useColors } from "./theme";

type Props = {
  sidePane?: boolean;
  focused?: boolean;
  refreshRef?: Ref<() => void>;
  onActionCommitted?: () => void;
  path: string;
  open: (path: string) => void;
  afterConsent: () => Promise<void>;
  signOut: () => Promise<void>;
};

/** Pinta cualquier pantalla que describe la casa: la pide, la reparte y ejecuta sus acciones. */
export function ScreenView({
  path,
  open,
  afterConsent,
  signOut,
  focused = true,
  sidePane = false,
  refreshRef,
  onActionCommitted,
}: Props) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState(width);
  const frame = useMemo(
    () => screenFrame(path, { sidePane, viewportWidth, width, height, fontScale }),
    [path, sidePane, viewportWidth, width, height, fontScale],
  );
  const source = useScreen({ path, source: frame.source, focused, open, refreshRef });
  const { screen, loading, refresh } = source;
  const layout = useMemo(() => screenLayout(frame, screen), [frame, screen]);
  const lines = useMemo(() => screenLines(layout, screen), [layout, screen]);
  const scroll = useLineScroll(lines, focused);
  const actions = useScreenActions({
    path,
    open,
    afterConsent,
    signOut,
    onActionCommitted,
    refresh,
    scroll,
  });
  const { form, photo, busy, activate, pressRow } = actions;
  const { desktop, album, sidebar, pad } = layout;

  const [visibleSection, setVisibleSection] = useState<string>();
  const trackSection = useRef(sidebar);
  trackSection.current = sidebar;
  // FlatList no admite que esta función cambie mientras está montada.
  const onSectionsVisible = useRef(({ viewableItems }: { viewableItems: { item: Line }[] }) => {
    if (trackSection.current) setVisibleSection(viewableItems[0]?.item.section.id);
  }).current;

  const pageHeading = layout.workspace && screen && (
    <TabletPageHeading
      screen={screen}
      tools={layout.tools}
      sections={layout.anchors}
      selected={visibleSection}
      sidebar={sidebar}
      path={path}
      busy={!!busy}
      pressRow={pressRow}
      jump={(id) => void activate("#" + id)}
      open={activate}
    />
  );
  const centeredReader = layout.reader && !sidebar;
  return (
    <>
      {layout.agenda && screen ? (
        <TabletAgenda
          screen={screen}
          initialActivity={new URLSearchParams(path.split("?")[1]).get("actividad")}
          focused={focused}
          open={activate}
          onRowPress={pressRow}
          busy={busy}
          loading={loading}
          refresh={refresh}
          error={source.error}
          actionError={form ? null : actions.error}
        />
      ) : (
        <View
          onLayout={({ nativeEvent }) => setViewportWidth(nativeEvent.layout.width)}
          style={{
            flex: 1,
            flexDirection: "row",
            maxWidth: desktop ? desktopPageWidth : undefined,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {sidebar && (
            <ScrollView
              testID="tablet-page-sidebar"
              keyboardShouldPersistTaps="handled"
              style={{ width: layout.metrics.sidebar + pad + 16, flexGrow: 0 }}
              contentContainerStyle={{
                paddingTop: 30,
                paddingBottom: 36,
                paddingLeft: pad,
                paddingRight: 16,
              }}
            >
              {pageHeading}
            </ScrollView>
          )}
          <FlatList
            ref={scroll.list}
            style={{ flex: 1, minWidth: 0 }}
            onViewableItemsChanged={onSectionsVisible}
            onScrollBeginDrag={scroll.cancelRetry}
            onScrollToIndexFailed={scroll.onFailed}
            data={lines}
            keyExtractor={(item) => item.key}
            initialNumToRender={album ? 4 : 12}
            maxToRenderPerBatch={album ? 3 : 10}
            windowSize={album ? 3 : 7}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={
              <RefreshControl
                refreshing={loading && !!screen}
                onRefresh={refresh}
                tintColor={c.action}
              />
            }
            contentContainerStyle={{
              paddingLeft: sidebar ? 16 : pad,
              paddingRight: pad,
              paddingTop: desktop ? (viewportWidth >= 720 ? 32 : 20) : 16,
              paddingBottom: 40,
              width: "100%",
              maxWidth: centeredReader ? 760 : layout.maxWidth,
              alignSelf: desktop && !centeredReader ? "flex-start" : "center",
            }}
            ListHeaderComponent={
              <ScreenHeader
                path={path}
                layout={layout}
                source={source}
                focused={focused}
                actions={actions}
              >
                {!sidebar && pageHeading}
              </ScreenHeader>
            }
            renderItem={({ item }) =>
              screen && (
                <ScreenLine
                  line={item}
                  layout={layout}
                  screen={screen}
                  focused={focused}
                  actions={actions}
                />
              )
            }
            ListFooterComponent={
              <View style={{ gap: 12 }}>
                {screen && album && <TabletAlbumEnd screen={screen} />}
                {["/app/yo", "/app/ajustes", "/autorizacion"].includes(path) && (
                  <Button
                    secondary
                    label={t("T-231")}
                    busy={busy === "logout"}
                    onPress={actions.logout}
                  />
                )}
              </View>
            }
          />
        </View>
      )}
      {photo && (
        <PhotoViewer
          url={photo}
          rows={
            screen?.sections.flatMap((section) =>
              section.rows.filter((row) => row.href?.startsWith("/api/fotos/")),
            ) ?? []
          }
          close={() => actions.setPhoto(null)}
          choose={actions.setPhoto}
        />
      )}
      {form && (
        <CommandForm
          command={form}
          context={screen?.title}
          busy={!!busy}
          error={actions.error}
          onClose={actions.closeForm}
          onSubmit={(values) => actions.execute(form, values)}
        />
      )}
    </>
  );
}
