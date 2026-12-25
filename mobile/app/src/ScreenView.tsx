import type { ImagePickerAsset } from "expo-image-picker";
import {
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ApiError,
  type Command,
  openFile,
  origin,
  type Row,
  request,
  type Screen,
  type Section,
  uploadPhoto,
} from "./api";
import { supportsAppleWallet } from "./appleWallet";
import { CommandSheet } from "./CommandSheet";
import { t, tList } from "./copy";
import { Emblem } from "./Emblem";
import { EvidenceField } from "./EvidenceField";
import { GameCard } from "./GameCatalogue";
import { Icon } from "./Icon";
import { LoanReminderButton } from "./logistics/LoanReminderButton";
import { LogisticsPanel } from "./logistics/LogisticsPanel";
import { refreshLoanReminders } from "./logistics/loanReminders";
import { Markdown } from "./Markdown";
import { PhotoField, PrivateImage, TabletPhotoViewer } from "./Media";
import { MemberHomeHeader } from "./MemberHomeHeader";
import { hasAnswer, NativeField } from "./NativeField";
import { DeliveryView } from "./operations/DeliveryView";
import { FieldTimer, useJudgeUpdates } from "./operations/FieldTimer";
import { NativePush } from "./Push";
import { localRoute } from "./routes";
import { Scanner } from "./Scanner";
import { TabletAgenda } from "./TabletAgenda";
import {
  isTabletCatalogueSection,
  TabletCatalogueSection,
  TabletGamesHeader,
} from "./TabletCatalogue";
import { TabletDirectory, usesTabletDirectory } from "./TabletDirectory";
import { TabletHome } from "./TabletHome";
import { TabletAlumniNotice, TabletMemberCard, usesTabletMemberCard } from "./TabletMemberCards";
import { TabletLinks, TabletPageHeading } from "./TabletPage";
import { TabletAlbumEnd, TabletPhotoRow, TabletPhotos, tabletPhotoRows } from "./TabletPhotos";
import { isTabletDevice } from "./tabletDevice";
import { desktopPageWidth } from "./tabletLayout";
import {
  isTabletLinkCollection,
  isTabletReadingPage,
  tabletLinkRows,
  tabletPageMetrics,
  tabletTools,
} from "./tabletPageLayout";
import { Button, Card, ErrorText, Label, useColors } from "./theme";
import { useAssemblyUpdates } from "./useAssemblyUpdates";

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
type Line =
  | {
      kind: "photo-strip";
      section: Section;
      group: ReturnType<typeof tabletPhotoRows>[number];
      key: string;
    }
  | { kind: "tablet-links"; section: Section; rows: Row[]; key: string }
  | { kind: "tablet-section"; section: Section; key: string }
  | { kind: "attendance"; section: Section; card: Section; key: string }
  | { kind: "section"; section: Section; key: string }
  | { kind: "row"; row: Row; section: Section; first: boolean; last: boolean; key: string };
const errText = (e: unknown) => (e instanceof Error ? e.message : t("T-033"));
function Form({
  command,
  context,
  onSubmit,
  onClose,
  busy,
  error,
}: {
  command: Command;
  context?: string;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, ImagePickerAsset>>({});
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploadingRef = useRef(false);
  const fields = command.fields ?? [];
  async function submit() {
    if (uploadingRef.current || evidenceBusy) return;
    uploadingRef.current = true;
    setUploading(true);
    setUploadError(null);
    try {
      const current = { ...values };
      for (const [name, asset] of Object.entries(photos)) current[name] = await uploadPhoto(asset);
      await onSubmit(current);
    } catch (err) {
      setUploadError(errText(err));
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }
  return (
    <CommandSheet
      context={context}
      title={command.label}
      close={() => {
        if (!busy && !uploading && !evidenceBusy) onClose();
      }}
      actions={
        <>
          <Button
            label={command.label}
            busy={busy || uploading || evidenceBusy}
            disabled={fields.some(
              (f) =>
                f.required &&
                !photos[f.name] &&
                !hasAnswer(f, values[f.name] ?? command.values?.[f.name]),
            )}
            onPress={submit}
          />
          <Button
            secondary
            disabled={busy || uploading || evidenceBusy}
            label={t("T-254")}
            onPress={onClose}
          />
        </>
      }
    >
      {fields.map((f) => (
        <View key={f.name} style={{ gap: 8 }}>
          <Label kind="card">{f.label}</Label>
          {f.type === "photo" ? (
            <PhotoField
              asset={photos[f.name]}
              choose={(asset) => setPhotos((v) => ({ ...v, [f.name]: asset }))}
              disabled={busy || uploading}
            />
          ) : f.type === "evidence" ? (
            <EvidenceField
              challengeId={command.values?.challengeId ?? ""}
              value={values[f.name] ?? command.values?.[f.name] ?? "[]"}
              disabled={busy || uploading}
              onBusyChange={setEvidenceBusy}
              onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
            />
          ) : (
            <NativeField
              field={f}
              value={values[f.name] ?? command.values?.[f.name] ?? ""}
              disabled={busy || uploading}
              onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
            />
          )}
          {f.help && <Label kind="secondary">{f.help}</Label>}
        </View>
      ))}
      <ErrorText text={uploadError ?? error} />
    </CommandSheet>
  );
}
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
  const desktop = !sidePane && isTabletDevice;
  const page = path.split("?")[0];
  const tabletAgenda = desktop && page === "/app/agenda";
  const metrics = tabletPageMetrics(Math.min(viewportWidth, desktopPageWidth), fontScale);
  const articleSidebar =
    desktop &&
    metrics.columns &&
    height >= 500 &&
    page.startsWith("/app/normativa/") &&
    isTabletReadingPage(path);
  const screenPath = tabletAgenda ? page : articleSidebar ? `${path}&indice=lateral` : path;
  const initialActivity = tabletAgenda
    ? new URLSearchParams(path.split("?")[1]).get("actividad")
    : null;
  const catalogue = page === "/app/juegos" ? "games" : page === "/app/yo" ? "profile" : null;
  const list = useRef<FlatList<Line>>(null);
  const gameHub = path.split("?")[0] === "/app/juegos";
  const [screen, setScreen] = useState<Screen | null>(null);
  const [loading, setLoading] = useState(true);
  const activeRequest = useRef<AbortController | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Command | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const locked = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const refresh = useCallback(() => {
    if (!focused) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError(null);
    request<Screen>(`/api/mobile/screen?path=${encodeURIComponent(screenPath)}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setScreen(data);
        if (path.split("?")[0] === "/app/inventario" || data.delivery) refreshLoanReminders();
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403, 404, 428].includes(err.status)) setScreen(null);
        if (
          err instanceof ApiError &&
          err.status === 428 &&
          err.path === "/autorizacion" &&
          path !== err.path
        )
          openRef.current(err.path);
        else if (
          err instanceof ApiError &&
          err.status === 403 &&
          err.path === "/app/egresados" &&
          path !== err.path
        )
          openRef.current(err.path);
        else setError(errText(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, [path, screenPath, focused]);
  useImperativeHandle(refreshRef, () => refresh, [refresh]);
  useEffect(() => {
    if (!focused) return;
    refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      listener.remove();
      activeRequest.current?.abort();
    };
  }, [focused, refresh]);
  useAssemblyUpdates(path, focused, refresh);
  useJudgeUpdates(path, focused, refresh);
  const pad = desktop ? metrics.inset : width >= 900 && !sidePane ? 28 : 18;
  const galleryHome = desktop && page === "/app/fotos";
  const album = desktop && page.startsWith("/app/fotos/");
  const desktopPhotos = galleryHome || album;
  const desktopHome = isTabletDevice && page === "/app" && !!screen?.home;
  const desktopAgenda = tabletAgenda && !!screen?.sections.some((s) => s.id === "agenda");
  const memberCards = desktop || (sidePane && page === "/app/asistencia");
  // These destinations already supply their own tablet composition and navigation.
  const dedicated =
    desktopHome ||
    desktopAgenda ||
    desktopPhotos ||
    gameHub ||
    page === "/app/asistencia" ||
    page === "/app/egresados" ||
    page === "/app/personas" ||
    page === "/app/directorio-institucional";
  const workspace = desktop && !dedicated && !screen?.delivery && !screen?.logistics;
  const tools = useMemo(
    () => (workspace && screen ? tabletTools(screen, page) : []),
    [workspace, screen, page],
  );
  const hasBody =
    !!screen &&
    screen.sections.some(
      (section) =>
        !tools.includes(section) &&
        (section.rows.length || section.title || section.id === "native-push"),
    );
  const sidebar = workspace && hasBody && metrics.columns && height >= 500;
  const reader = workspace && isTabletReadingPage(path);
  const maxWidth = desktop ? desktopPageWidth : 880;
  const innerWidth = sidebar
    ? metrics.body
    : Math.max(0, Math.min(maxWidth, viewportWidth) - 2 * pad);
  const [visibleSection, setVisibleSection] = useState<string>();
  const trackSection = useRef(sidebar);
  trackSection.current = sidebar;
  const onSectionsVisible = useRef(({ viewableItems }: { viewableItems: { item: Line }[] }) => {
    if (trackSection.current) setVisibleSection(viewableItems[0]?.item.section.id);
  }).current;
  const sectionAnchors = useMemo(
    () =>
      workspace && screen
        ? screen.sections.filter((section) => section.title && !tools.includes(section))
        : [],
    [workspace, screen, tools],
  );
  const groupPolls =
    desktop && screen?.logistics?.kind === "availability"
      ? screen.sections.find((section) => section.id === "polls")
      : undefined;
  const lines = useMemo(() => {
    const result: Line[] = [];
    if (desktopHome || desktopAgenda) return result;
    const attendance =
      desktop && page === "/app/asistencia" && metrics.columns
        ? screen?.sections.filter((section) => usesTabletMemberCard(page, section))
        : undefined;
    const scan = attendance?.find((section) => section.id === "scanner");
    const carnet = attendance?.find((section) => section.id === "card");
    for (const section of screen?.sections ?? []) {
      if (scan && carnet) {
        if (section === scan) {
          result.push({ kind: "attendance", section: scan, card: carnet, key: scan.id });
          continue;
        }
        if (section === carnet) continue;
      }
      if (section === groupPolls || tools.includes(section)) continue;
      if (desktop && screen?.delivery && section.id === "reservation" && section.rows.length === 1)
        continue;
      if (galleryHome && ["cover", "featured", "albums", "empty"].includes(section.id)) continue;
      if (album && section.id === "photos") {
        for (const group of tabletPhotoRows(section.rows, innerWidth)) {
          result.push({ kind: "photo-strip", section, group, key: "strip-" + group.id });
        }
        continue;
      }
      if (
        (memberCards && usesTabletMemberCard(page, section)) ||
        (desktop &&
          ((catalogue && isTabletCatalogueSection(catalogue, section)) ||
            usesTabletDirectory(page, section)))
      ) {
        result.push({ kind: "tablet-section", section, key: section.id });
        continue;
      }
      if (
        (section.title || section.id === "scanner" || section.id === "native-push") &&
        (!gameHub || section.id !== "color")
      )
        result.push({ kind: "section", section, key: `${section.id}-header` });
      const rows =
        section.id === "wallet"
          ? section.rows.filter(
              (row) =>
                (row.href !== "/api/wallet/apple" || supportsAppleWallet()) &&
                (row.href !== "/api/wallet/google" || Platform.OS === "android"),
            )
          : section.rows;
      if (desktop && isTabletLinkCollection(section) && rows.length) {
        for (const group of tabletLinkRows(rows, innerWidth, fontScale)) {
          result.push({
            kind: "tablet-links",
            section,
            rows: group,
            key: section.id + "/links/" + group[0].id,
          });
        }
        continue;
      }
      rows.forEach((row, i) => {
        result.push({
          kind: "row",
          section,
          row,
          first: i === 0,
          last: i === rows.length - 1,
          key: `${section.id}/${row.id}`,
        });
      });
    }
    return result;
  }, [
    groupPolls,
    screen,
    tools,
    metrics.columns,
    fontScale,
    gameHub,
    catalogue,
    desktop,
    desktopHome,
    desktopAgenda,
    memberCards,
    galleryHome,
    album,
    innerWidth,
    page,
  ]);
  const activate = useCallback(
    async (href: string) => {
      setActionError(null);
      clearTimeout(scrollRetry.current);
      scrollAttempts.current = 0;
      try {
        if (/^\/api\/fotos\/[a-z0-9]{10,40}$/.test(href)) {
          setPhoto(href);
          return;
        }
        if (href.startsWith(origin + "/")) {
          const local = new URL(href);
          href = local.pathname + local.search + local.hash;
        }
        if (href.startsWith("#")) {
          const i = lines.findIndex((line) => line.section.id === href.slice(1));
          if (i >= 0) list.current?.scrollToIndex({ index: i, animated: true });
          return;
        }
        const settingsAnchor =
          /^\/app\/ajustes#(mis-datos|notificaciones|calendario|sesiones|consentimientos|privacidad)$/.exec(
            href,
          );
        if (settingsAnchor) href = `/app/ajustes/${settingsAnchor[1]}`;
        else if (href.includes("#") && localRoute(href.split("#")[0])) href = href.split("#")[0];
        if (localRoute(href)) {
          if (href.startsWith("/api/")) await openFile(href);
          else if (
            href.startsWith("/app") ||
            href.startsWith("/a/") ||
            href.startsWith("/admin") ||
            href === "/autorizacion" ||
            href.startsWith("/f/")
          )
            open(href);
          else await Linking.openURL(origin + href);
        } else if (/^(?:https:\/\/|mailto:|tel:)/i.test(href)) await Linking.openURL(href);
        else throw new Error(t("T-032"));
      } catch (e) {
        setActionError(errText(e));
      }
    },
    [open, lines],
  );
  async function execute(action: Command, fields: Record<string, string>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(action.id);
    setActionError(null);
    try {
      const { href } = await request<{ href: string }>("/api/mobile/action", {
        method: "POST",
        body: { id: action.id, values: { ...action.values, ...fields } },
      });
      if (action.id === "consent") {
        await afterConsent();
        setForm(null);
        return;
      }
      onActionCommitted?.();
      setForm(null);
      if (href === path) refresh();
      else await activate(href);
    } catch (e) {
      setActionError(errText(e));
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function pressRow(row: Row) {
    const action = row.action;
    if (row.browser && row.href && localRoute(row.href)) {
      void Linking.openURL(origin + row.href).catch((err) => setActionError(errText(err)));
      return;
    }
    if (action) {
      if (action.fields?.length) {
        setActionError(null);
        setForm(action);
      } else void execute(action, {});
    } else if (row.href) void activate(row.href);
  }
  const scrollRetry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollAttempts = useRef(0);
  useEffect(() => {
    if (focused) scrollAttempts.current = 0;
    return () => clearTimeout(scrollRetry.current);
  }, [focused]);
  const profile = path === "/app/yo" || path === "/app/ajustes" || path === "/autorizacion";
  const [subtitle, alumniNotice] =
    desktop && page === "/app/egresados"
      ? (screen?.subtitle ?? "").split("\n")
      : [screen?.subtitle];
  const customHeader = desktopHome || (desktop && (desktopPhotos || gameHub || workspace));
  const pageHeading = workspace && screen && (
    <TabletPageHeading
      screen={screen}
      tools={tools}
      sections={sectionAnchors}
      selected={visibleSection}
      sidebar={sidebar}
      path={path}
      busy={!!busy}
      pressRow={pressRow}
      jump={(id) => void activate("#" + id)}
      open={activate}
    />
  );
  return (
    <>
      {desktopAgenda && screen ? (
        <TabletAgenda
          screen={screen}
          initialActivity={initialActivity}
          focused={focused}
          open={activate}
          onRowPress={pressRow}
          busy={busy}
          loading={loading}
          refresh={refresh}
          error={error}
          actionError={form ? null : actionError}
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
              style={{ width: metrics.sidebar + pad + 16, flexGrow: 0 }}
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
            ref={list}
            style={{ flex: 1, minWidth: 0 }}
            onViewableItemsChanged={onSectionsVisible}
            onScrollBeginDrag={() => clearTimeout(scrollRetry.current)}
            onScrollToIndexFailed={(info) => {
              list.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: false,
              });
              if (scrollAttempts.current >= 4 || info.index >= lines.length) return;
              scrollAttempts.current += 1;
              clearTimeout(scrollRetry.current);
              scrollRetry.current = setTimeout(
                () => list.current?.scrollToIndex({ index: info.index, animated: true }),
                150,
              );
            }}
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
              maxWidth: reader && !sidebar ? 760 : maxWidth,
              alignSelf: reader && !sidebar ? "center" : desktop ? "flex-start" : "center",
            }}
            ListHeaderComponent={
              <View style={{ gap: 8, marginBottom: screen ? (desktop ? 24 : 20) : 0 }}>
                {!sidebar && pageHeading}
                {screen && desktopPhotos && (
                  <TabletPhotos screen={screen} path={path} width={innerWidth} open={activate} />
                )}
                {screen && desktopHome && (
                  <TabletHome
                    screen={screen}
                    width={innerWidth}
                    open={activate}
                    onRowPress={pressRow}
                    busy={busy}
                  />
                )}
                {screen && desktop && gameHub && (
                  <TabletGamesHeader screen={screen} open={activate} />
                )}
                {!customHeader && screen?.eyebrow && (
                  <Label kind="label" color={c.muted}>
                    {screen.eyebrow}
                  </Label>
                )}
                {!customHeader &&
                  (screen?.home ? (
                    <MemberHomeHeader screen={screen} home={screen.home} open={open} />
                  ) : (
                    screen && (
                      <>
                        <Label kind="title">{screen.title}</Label>
                        {subtitle && <Label color={c.muted}>{subtitle}</Label>}
                        {alumniNotice && <TabletAlumniNotice text={alumniNotice} />}
                      </>
                    )
                  ))}
                {screen?.links && !customHeader && (
                  <View style={{ gap: 8, flexDirection: "row", flexWrap: "wrap" }}>
                    {screen.links.map((link) => (
                      <Button
                        secondary
                        key={link.id}
                        label={link.title}
                        onPress={() => void activate(link.href)}
                      />
                    ))}
                  </View>
                )}
                {screen?.delivery && focused && (
                  <DeliveryView
                    key={screen.delivery.id + screen.delivery.status}
                    delivery={screen.delivery}
                    reservation={
                      desktop
                        ? screen.sections.find(
                            (section) => section.id === "reservation" && section.rows.length === 1,
                          )?.rows[0]
                        : undefined
                    }
                    refresh={refresh}
                  />
                )}
                {screen?.logistics &&
                  (focused || ["availability", "inventory"].includes(screen.logistics.kind)) && (
                    <LogisticsPanel
                      screen={screen}
                      polls={groupPolls}
                      open={open}
                      reload={refresh}
                    />
                  )}
                {desktop && !screen && (loading || error) ? (
                  <Card
                    style={{ alignSelf: "center", width: "100%", maxWidth: 520, marginTop: 32 }}
                  >
                    {loading && (
                      <ActivityIndicator
                        accessibilityLabel={t("T-3020")}
                        size="large"
                        color={c.action}
                      />
                    )}
                    <ErrorText text={error} />
                    {error && <Button label={t("T-245")} onPress={refresh} />}
                  </Card>
                ) : (
                  loading &&
                  !screen && (
                    <ActivityIndicator
                      accessibilityLabel={t("T-3020")}
                      size="large"
                      color={c.action}
                      style={{ marginTop: 48 }}
                    />
                  )
                )}
                {!form && <ErrorText text={actionError} />}
                {(!desktop || !!screen) && !!error && (
                  <>
                    <ErrorText text={error} />
                    <Button label={t("T-245")} onPress={refresh} />
                  </>
                )}
              </View>
            }
            renderItem={({ item }) => {
              if (item.kind === "attendance")
                return (
                  <View style={{ flexDirection: "row", gap: 20, marginBottom: 24 }}>
                    {[item.section, item.card].map((section) => (
                      <View key={section.id} style={{ flex: 1, minWidth: 0 }}>
                        <TabletMemberCard
                          path={page}
                          section={section}
                          sections={screen?.sections ?? []}
                          open={open}
                          focused={focused}
                        />
                      </View>
                    ))}
                  </View>
                );
              if (item.kind === "tablet-links")
                return <TabletLinks rows={item.rows} open={pressRow} busy={!!busy} />;
              if (item.kind === "photo-strip")
                return <TabletPhotoRow group={item.group} open={activate} />;
              if (item.kind === "tablet-section") {
                if (usesTabletDirectory(page, item.section))
                  return (
                    <TabletDirectory
                      path={page}
                      section={item.section}
                      width={innerWidth}
                      execute={execute}
                      busy={!!busy}
                    />
                  );
                if (catalogue)
                  return (
                    <TabletCatalogueSection
                      kind={catalogue}
                      section={item.section}
                      open={activate}
                      width={innerWidth}
                    />
                  );
                return (
                  <View style={{ marginBottom: sidePane ? 16 : 32 }}>
                    <TabletMemberCard
                      path={page}
                      section={item.section}
                      sections={screen?.sections ?? []}
                      open={open}
                      focused={focused}
                    />
                  </View>
                );
              }
              if (item.kind === "section")
                return (
                  <View style={{ gap: 12, marginTop: 8, marginBottom: 12 }}>
                    {item.section.title && (
                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <Label kind="section">{item.section.title}</Label>
                        {item.section.link && (
                          <Pressable
                            accessibilityRole="link"
                            hitSlop={5}
                            onPress={() => item.section.link && open(item.section.link.href)}
                            style={{ minHeight: 44, justifyContent: "center" }}
                          >
                            <Label
                              kind="secondary"
                              color={c.action}
                              style={{ textDecorationLine: "underline" }}
                            >
                              {item.section.link.title}
                            </Label>
                          </Pressable>
                        )}
                      </View>
                    )}
                    {item.section.description && (
                      <Label kind="label" color={c.muted}>
                        {item.section.description}
                      </Label>
                    )}
                    {item.section.id === "scanner" && focused && <Scanner open={open} />}
                    {item.section.id === "native-push" && <NativePush />}
                  </View>
                );
              const { row, first, last } = item;
              if (
                gameHub &&
                row.href &&
                (item.section.id === "color" || item.section.id === "catalogue")
              )
                return (
                  <GameCard
                    hero={item.section.id === "color"}
                    title={item.section.title ?? row.title}
                    row={row}
                    open={open}
                  />
                );
              const featured = item.section.style === "feature";
              const action = row.action;
              const press = () => pressRow(row);
              const agendaItem = item.section.id === "agenda";
              const separated = agendaItem;
              const style = {
                backgroundColor: featured ? "#0b3158" : c.surface,
                paddingTop: row.primary ? 0 : 16,
                paddingBottom: 16,
                paddingHorizontal: 18,
                marginBottom: last || separated ? 14 : 0,
                borderTopLeftRadius: first || separated ? 18 : 0,
                borderTopRightRadius: first || separated ? 18 : 0,
                borderBottomLeftRadius: last || separated ? 18 : 0,
                borderBottomRightRadius: last || separated ? 18 : 0,
                borderBottomWidth:
                  last || separated || item.section.id === "next" || action?.id === "onboarding"
                    ? 0
                    : 1,
                borderBottomColor: c.line,
                gap: 8,
              };
              if (row.primary || action?.id === "onboarding") {
                const onboard = action?.id === "onboarding";
                return (
                  <View style={style}>
                    {onboard && <Label kind="card">{row.title}</Label>}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={onboard ? row.title + ". " + action.label : row.title}
                      disabled={!!busy}
                      onPress={press}
                      style={({ pressed }) => ({
                        alignSelf: "flex-start",
                        minHeight: 44,
                        justifyContent: "center",
                        paddingHorizontal: 16,
                        borderRadius: 14,
                        backgroundColor: onboard ? c.subtle : c.action,
                        opacity: pressed ? 0.8 : 1,
                      })}
                    >
                      <Label kind="card" color={onboard ? c.ink : c.onAction}>
                        {onboard ? action.label : row.title}
                      </Label>
                    </Pressable>
                  </View>
                );
              }
              const content = (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    {row.emblem && <Emblem emblem={row.emblem} />}
                    {row.avatar && row.image && (
                      <PrivateImage path={row.image} label={row.title} avatar />
                    )}
                    <View style={{ flex: 1, gap: 4 }}>
                      {row.meta && (
                        <Label kind="label" color={featured ? "#b2c6e8" : c.muted}>
                          {row.meta}
                        </Label>
                      )}
                      {row.badge && (
                        <View
                          style={{
                            alignSelf: "flex-start",
                            borderRadius: 8,
                            paddingVertical: 3,
                            paddingHorizontal: 8,
                            backgroundColor: row.badge.active ? "#ffd64a" : c.selected,
                          }}
                        >
                          <Label kind="label" color={row.badge.active ? "#001f3e" : c.ink}>
                            {row.badge.label}
                          </Label>
                        </View>
                      )}
                      {!!row.title && (
                        <Label
                          kind={reader && !action && !row.href ? "body" : "card"}
                          color={featured ? "#f6f6f6" : c.ink}
                        >
                          {row.title}
                        </Label>
                      )}
                      {row.detail && (
                        <Label
                          selectable={row.id === "url"}
                          color={featured ? "#d4dff0" : c.muted}
                          kind="secondary"
                        >
                          {row.detail}
                        </Label>
                      )}
                      {action && row.title !== action.label && (
                        <Label kind="card" color={featured ? "#fff" : c.action}>
                          {action.label}
                        </Label>
                      )}
                    </View>
                    {busy === action?.id && busy ? (
                      <ActivityIndicator color={c.action} />
                    ) : row.href || action ? (
                      <Icon name="ChevronRight" color={featured ? "#fff" : c.muted} />
                    ) : null}
                  </View>
                  {!row.avatar && row.image && <PrivateImage path={row.image} label={row.title} />}
                  {row.timer && focused && <FieldTimer timer={row.timer} />}
                  {row.loanReminder && focused && (
                    <LoanReminderButton id={row.id} {...row.loanReminder} />
                  )}
                  {row.markdown && <Markdown source={row.markdown} open={activate} />}
                  {row.qr && (
                    <View
                      accessible
                      accessibilityRole="image"
                      accessibilityLabel={row.title}
                      style={{
                        alignSelf: "center",
                        padding: 16,
                        backgroundColor: "white",
                        marginVertical: 12,
                      }}
                    >
                      <QRCode value={row.qr} size={Math.min(220, width - 112)} />
                    </View>
                  )}
                </>
              );
              return action || row.href ? (
                <Pressable
                  disabled={!!busy}
                  accessibilityRole={action ? "button" : "link"}
                  onPress={press}
                  style={({ pressed }) => [style, { opacity: pressed ? 0.77 : 1 }]}
                >
                  {content}
                </Pressable>
              ) : (
                <View style={style}>{content}</View>
              );
            }}
            ListFooterComponent={
              <View style={{ gap: 12 }}>
                {screen && album && <TabletAlbumEnd screen={screen} />}
                {profile && (
                  <Button
                    secondary
                    label={t("T-231")}
                    busy={busy === "logout"}
                    onPress={async () => {
                      if (locked.current) return;
                      locked.current = true;
                      setBusy("logout");
                      try {
                        await signOut();
                      } catch (e) {
                        setActionError(errText(e));
                      } finally {
                        locked.current = false;
                        setBusy(null);
                      }
                    }}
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
          close={() => setPhoto(null)}
          choose={setPhoto}
        />
      )}
      {form && (
        <Form
          command={form}
          context={screen?.title}
          busy={!!busy}
          error={actionError}
          onClose={() => {
            setForm(null);
            setActionError(null);
          }}
          onSubmit={(v) => execute(form, v)}
        />
      )}
    </>
  );
}

function PhotoViewer({
  url,
  rows,
  close,
  choose,
}: {
  url: string;
  rows: Row[];
  close: () => void;
  choose: (p: string) => void;
}) {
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
