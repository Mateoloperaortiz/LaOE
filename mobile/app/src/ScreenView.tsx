import { type ReactNode, type Ref, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import type { Screen } from "./api";
import { t } from "./copy";
import { CommandForm } from "./screen/CommandForm";
import { type Layout, listStyle, screenFrame, screenLayout } from "./screen/layout";
import { type Line, screenLines } from "./screen/lines";
import { PhotoViewer } from "./screen/PhotoViewer";
import { ScreenHeader } from "./screen/ScreenHeader";
import { ScreenLine } from "./screen/ScreenLine";
import { useLineScroll } from "./screen/useLineScroll";
import { type LoadedScreen, useScreen } from "./screen/useScreen";
import { type ScreenActions, useScreenActions } from "./screen/useScreenActions";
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
  const { width, height, fontScale } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState(width);
  const frame = useMemo(
    () => screenFrame(path, { sidePane, viewportWidth, width, height, fontScale }),
    [path, sidePane, viewportWidth, width, height, fontScale],
  );
  const loaded = useScreen({ path, requestPath: frame.requestPath, focused, open, refreshRef });
  const { screen, refresh } = loaded;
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
  return (
    <>
      {layout.agenda && screen ? (
        <TabletAgenda
          screen={screen}
          initialActivity={new URLSearchParams(path.split("?")[1]).get("actividad")}
          focused={focused}
          loaded={loaded}
          actions={actions}
        />
      ) : (
        <View
          onLayout={({ nativeEvent }) => setViewportWidth(nativeEvent.layout.width)}
          style={{
            flex: 1,
            flexDirection: "row",
            maxWidth: layout.desktop ? desktopPageWidth : undefined,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <ScreenList
            path={path}
            layout={layout}
            lines={lines}
            loaded={loaded}
            scroll={scroll}
            focused={focused}
            actions={actions}
          />
        </View>
      )}
      <Dialogs screen={screen} actions={actions} />
    </>
  );
}

/** La lista de la pantalla, con su índice al lado cuando cabe. */
function ScreenList({
  path,
  layout,
  lines,
  loaded,
  scroll,
  focused,
  actions,
}: {
  path: string;
  layout: Layout;
  lines: Line[];
  loaded: LoadedScreen;
  scroll: ReturnType<typeof useLineScroll>;
  focused: boolean;
  actions: ScreenActions;
}) {
  const c = useColors();
  const { screen, loading, refresh } = loaded;
  const { album, sidebar } = layout;
  const [visibleSection, onSectionsVisible] = useVisibleSection(sidebar);
  const pageHeading = layout.workspace && screen && (
    <TabletPageHeading
      screen={screen}
      layout={layout}
      actions={actions}
      path={path}
      selected={visibleSection}
    />
  );
  return (
    <>
      {sidebar && <Sidebar layout={layout}>{pageHeading}</Sidebar>}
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
        contentContainerStyle={listStyle(layout)}
        ListHeaderComponent={
          <ScreenHeader layout={layout} loaded={loaded} focused={focused} actions={actions}>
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
        ListFooterComponent={<Footer screen={screen} album={album} path={path} actions={actions} />}
      />
    </>
  );
}

/** La foto ampliada y el formulario del comando abierto. */
function Dialogs({ screen, actions }: { screen: Screen | null; actions: ScreenActions }) {
  const { form, photo } = actions;
  return (
    <>
      {photo && (
        <PhotoViewer
          url={photo}
          sections={screen?.sections ?? []}
          close={() => actions.setPhoto(null)}
          choose={actions.setPhoto}
        />
      )}
      {form && (
        <CommandForm
          command={form}
          context={screen?.title}
          busy={!!actions.busy}
          error={actions.error}
          onClose={actions.closeForm}
          onSubmit={(values) => actions.execute(form, values)}
        />
      )}
    </>
  );
}

/** La sección que se ve en la lista, para marcarla en el índice lateral. */
function useVisibleSection(sidebar: boolean) {
  const [visibleSection, setVisibleSection] = useState<string>();
  const trackSection = useRef(sidebar);
  trackSection.current = sidebar;
  // FlatList no admite que esta función cambie mientras está montada.
  const onSectionsVisible = useRef(({ viewableItems }: { viewableItems: { item: Line }[] }) => {
    if (trackSection.current) setVisibleSection(viewableItems[0]?.item.section.id);
  }).current;
  return [visibleSection, onSectionsVisible] as const;
}

function Sidebar({ layout, children }: { layout: Layout; children: ReactNode }) {
  return (
    <ScrollView
      testID="tablet-page-sidebar"
      keyboardShouldPersistTaps="handled"
      style={{ width: layout.metrics.sidebar + layout.pad + 16, flexGrow: 0 }}
      contentContainerStyle={{
        paddingTop: 30,
        paddingBottom: 36,
        paddingLeft: layout.pad,
        paddingRight: 16,
      }}
    >
      {children}
    </ScrollView>
  );
}

function Footer({
  screen,
  album,
  path,
  actions,
}: {
  screen: Screen | null;
  album: boolean;
  path: string;
  actions: ScreenActions;
}) {
  return (
    <View style={{ gap: 12 }}>
      {screen && album && <TabletAlbumEnd screen={screen} />}
      {["/app/yo", "/app/ajustes", "/autorizacion"].includes(path) && (
        <Button
          secondary
          label={t("T-231")}
          busy={actions.busy === "logout"}
          onPress={actions.logout}
        />
      )}
    </View>
  );
}
