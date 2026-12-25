import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { Row, Screen } from "./api";
import { t } from "./copy";
import { PrivateImage } from "./Media";
import { type PhotoGroup, tabletPhotoRows } from "./tabletPhotoLayout";
import { Label, useColors } from "./theme";

const navy = "#001f3e";
const paper = "#f6f6f6";
type Open = (path: string) => void;
const icons = {
  arrow: "M6 18 18 6M6 6h12v12",
  back: "M20 12H4m7-7-7 7 7 7",
  lock: "M8 10V7a4 4 0 0 1 8 0v3m-10 0h12v11H6z",
};

function Icon({
  name,
  color,
  size = 16,
}: {
  name: keyof typeof icons;
  color: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={icons[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function MembersOnly() {
  const c = useColors();
  return (
    <View style={styles.iconLabel}>
      <Icon name="lock" color={c.muted} />
      <Label kind="secondary" style={styles.small}>
        {t("T-3271")}
      </Label>
    </View>
  );
}

function Endnote({ title }: { title: string }) {
  const c = useColors();
  return (
    <View style={[styles.endnote, { borderColor: c.line }]}>
      <Label kind="secondary" style={styles.noteText}>
        {t("T-3296", { coleccion: title })}
      </Label>
      <Label style={styles.signature}>{t("T-037")}</Label>
    </View>
  );
}

export function TabletPhotoRow({ group, open }: { group: PhotoGroup; open: Open }) {
  const c = useColors();
  return (
    <View style={styles.photoLine}>
      {group.tiles.map(({ photo, width, height }, i) => (
        <Pressable
          key={photo.id}
          accessibilityRole="button"
          accessibilityLabel={t("T-3284", { n: group.offset + i + 1 })}
          accessibilityHint={photo.title}
          onPress={() => photo.href && open(photo.href)}
          style={({ pressed }) => [
            { width, height, backgroundColor: c.subtle, opacity: pressed ? 0.8 : 1 },
            styles.photo,
          ]}
        >
          {photo.image && <PrivateImage path={photo.image} label={photo.title} thumbnail />}
        </Pressable>
      ))}
    </View>
  );
}

function Albums({ rows, width, open }: { rows: Row[]; width: number; open: Open }) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const columns = Math.max(1, Math.min(3, Math.floor((width + 16) / (210 * fontScale + 16))));
  const tileWidth = Math.max(1, (width - 16 * (columns - 1)) / columns);
  return (
    <View style={styles.albumGrid}>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="link"
          accessibilityLabel={t("T-3285", { album: row.title })}
          onPress={() => row.href && open(row.href)}
          style={({ pressed }) => ({ width: tileWidth, opacity: pressed ? 0.8 : 1 })}
        >
          <View style={[styles.albumPicture, { backgroundColor: c.subtle }]}>
            {row.image && <PrivateImage path={row.image} label={row.title} thumbnail />}
            <View style={styles.albumArrow}>
              <Icon name="arrow" color={navy} />
            </View>
          </View>
          <Label kind="card" style={styles.albumName}>
            {row.title}
          </Label>
          <Label kind="secondary" style={styles.small}>
            {[row.detail, row.meta].filter(Boolean).join("  ")}
          </Label>
        </Pressable>
      ))}
    </View>
  );
}

export function TabletAlbumEnd({ screen }: { screen: Screen }) {
  const { album } = screen;
  if (!album) return null;
  const displayed =
    screen.sections.find((section) => section.id === "photos")?.rows.filter((row) => !!row.image)
      .length ?? 0;
  const last = Math.min(album.count, (album.page - 1) * album.pageSize + displayed);
  return (
    <View>
      <Label accessibilityLiveRegion="polite" style={styles.count}>
        {t("T-3289", { actual: last, total: album.count })}
      </Label>
      <Endnote title={album.collectionTitle} />
    </View>
  );
}

type Tab = "featured" | "albums";
const rowsOf = (screen: Screen, id: string) =>
  screen.sections.find((section) => section.id === id)?.rows ?? [];

export function TabletPhotos({
  screen,
  path,
  width,
  open,
}: {
  screen: Screen;
  path: string;
  width: number;
  open: Open;
}) {
  if (path.split("?")[0] !== "/app/fotos") return <AlbumHeading screen={screen} open={open} />;
  return <Gallery screen={screen} width={width} open={open} />;
}

function AlbumHeading({ screen, open }: { screen: Screen; open: Open }) {
  const c = useColors();
  const title = screen.album?.collectionTitle;
  return (
    <View>
      <Pressable
        style={[styles.iconLabel, styles.back]}
        accessibilityRole="link"
        onPress={() => open("/app/fotos")}
      >
        <Icon name="back" color={c.ink} size={18} />
        <Label kind="label">{title ? t("T-3283", { coleccion: title }) : t("T-3270")}</Label>
      </Pressable>
      <View style={[styles.between, styles.albumIntro]}>
        <View style={styles.shrink}>
          <Label kind="title">{screen.title}</Label>
          {screen.subtitle && (
            <Label kind="secondary" style={styles.albumMeta}>
              {screen.subtitle}
            </Label>
          )}
        </View>
        <MembersOnly />
      </View>
      {!rowsOf(screen, "photos").some((row) => row.image) && (
        <Label kind="secondary">{t("T-3295")}</Label>
      )}
    </View>
  );
}

function Gallery({ screen, width, open }: { screen: Screen; width: number; open: Open }) {
  const [tab, setTab] = useState<Tab>("featured");
  const c = useColors();
  const [cover] = rowsOf(screen, "cover");
  const albums = rowsOf(screen, "albums");
  return (
    <View>
      <View style={[styles.iconLabel, styles.crumb]}>
        <Label kind="secondary" style={styles.small}>
          {t("T-3299")}
        </Label>
        <Icon name="arrow" color={c.muted} size={14} />
        <Label kind="secondary" style={styles.small}>
          {screen.title}
        </Label>
      </View>
      <View style={[styles.between, styles.heading]}>
        <Label kind="title">{screen.title}</Label>
        <MembersOnly />
      </View>
      {cover ? (
        <>
          <Cover cover={cover} width={width} />
          <GalleryTabs tab={tab} choose={setTab} />
          {tab === "featured" ? (
            <Featured
              photos={rowsOf(screen, "featured")}
              albums={albums}
              width={width}
              open={open}
              showAlbums={() => setTab("albums")}
            />
          ) : (
            <>
              <Label kind="section" style={styles.sectionHeading}>
                {t("T-3281")}
              </Label>
              {albums.length ? (
                <Albums rows={albums} width={width} open={open} />
              ) : (
                <Label kind="secondary">{t("T-3294")}</Label>
              )}
            </>
          )}
          <Endnote title={cover.title} />
        </>
      ) : (
        <Label kind="secondary">{t("T-3294")}</Label>
      )}
    </View>
  );
}

function Cover({ cover, width }: { cover: Row; width: number }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.4;
  const size = width >= 850 ? 80 : 70;
  return (
    <View style={[styles.hero, stacked && { flexDirection: "column" }]}>
      <View
        style={[
          styles.heroCopy,
          { width: stacked ? "100%" : "36.17%", padding: width >= 850 ? 32 : 25 },
        ]}
      >
        <Label
          kind="section"
          color="#ffd84b"
          style={[styles.heroTitle, { fontSize: size, lineHeight: size * 0.92 }]}
        >
          {cover.title.replace(/ (\d{4})$/, "\n$1")}
        </Label>
        {cover.detail && (
          <Label color={paper} style={styles.heroText}>
            {cover.detail}
          </Label>
        )}
      </View>
      {cover.image && (
        <View style={[styles.heroPicture, stacked && { minHeight: 200 }]}>
          <View style={StyleSheet.absoluteFill}>
            <PrivateImage path={cover.image} label={cover.title} thumbnail />
          </View>
          <View style={styles.legend}>
            <Label kind="label" color={navy} style={styles.noteText}>
              {t("T-3273")}
            </Label>
          </View>
        </View>
      )}
    </View>
  );
}

function GalleryTabs({ tab, choose }: { tab: Tab; choose: (tab: Tab) => void }) {
  const c = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: c.line }]}>
      {(["featured", "albums"] as const).map((key) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === key }}
          onPress={() => choose(key)}
          style={[styles.tab, { borderColor: tab === key ? c.ink : "transparent" }]}
        >
          <Label kind="card" color={tab === key ? c.ink : c.muted} style={styles.tabText}>
            {t(key === "featured" ? "T-3274" : "T-3275")}
          </Label>
        </Pressable>
      ))}
    </View>
  );
}

function Featured({
  photos,
  albums,
  width,
  open,
  showAlbums,
}: {
  photos: Row[];
  albums: Row[];
  width: number;
  open: Open;
  showAlbums: () => void;
}) {
  const c = useColors();
  const groups = tabletPhotoRows(photos, width);
  return (
    <>
      <View style={[styles.between, styles.sectionHeading]}>
        <View style={styles.shrink}>
          <Label kind="section">{t("T-3276")}</Label>
          <Label kind="secondary" style={styles.small}>
            {t("T-3277")}
          </Label>
        </View>
        <Pressable accessibilityRole="button" style={styles.textAction} onPress={showAlbums}>
          <Label kind="label">{t("T-3278")}</Label>
          <Icon name="arrow" color={c.ink} />
        </Pressable>
      </View>
      {groups.length ? (
        groups.map((group) => <TabletPhotoRow key={group.id} group={group} open={open} />)
      ) : (
        <Label kind="secondary">{t("T-3294")}</Label>
      )}
      {albums.length > 0 && (
        <>
          <View style={[styles.sectionHeading, styles.nextSection]}>
            <Label kind="section">{t("T-3279")}</Label>
            <Label kind="secondary" style={styles.small}>
              {t("T-3280")}
            </Label>
          </View>
          <Albums rows={albums} width={width} open={open} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 12, lineHeight: 18 },
  noteText: { fontSize: 11, lineHeight: 15 },
  signature: { fontFamily: "Sofia", fontSize: 22, lineHeight: 26 },
  iconLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  crumb: { marginBottom: 14, gap: 8 },
  heading: { marginBottom: 20 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  shrink: { flexShrink: 1, gap: 4 },
  hero: {
    minHeight: 320,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: navy,
    flexDirection: "row",
  },
  heroCopy: { justifyContent: "center", gap: 16 },
  heroTitle: {
    fontFamily: "Sofia",
    textTransform: "uppercase",
    letterSpacing: -1.6,
    includeFontPadding: false,
  },
  heroText: { maxWidth: 200, fontSize: 14, lineHeight: 22 },
  heroPicture: { flex: 1, overflow: "hidden" },
  legend: {
    position: "absolute",
    bottom: 14,
    right: 14,
    backgroundColor: paper,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  tabs: { flexDirection: "row", gap: 24, marginVertical: 24, borderBottomWidth: 1 },
  tab: {
    minHeight: 44,
    justifyContent: "center",
    borderBottomWidth: 3,
    paddingTop: 10,
    paddingBottom: 9,
  },
  tabText: { fontSize: 14, lineHeight: 20 },
  sectionHeading: { marginBottom: 18, gap: 4 },
  textAction: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  nextSection: { marginTop: 24 },
  photoLine: { flexDirection: "row", gap: 8, marginBottom: 8 },
  photo: { borderRadius: 7, overflow: "hidden", justifyContent: "center" },
  albumGrid: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 22 },
  albumPicture: { aspectRatio: 1.6, borderRadius: 10, overflow: "hidden" },
  albumArrow: {
    position: "absolute",
    right: 9,
    bottom: 9,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: paper,
    alignItems: "center",
    justifyContent: "center",
  },
  albumName: { marginTop: 10, marginBottom: 3, fontSize: 15, lineHeight: 21 },
  back: { alignSelf: "flex-start", minHeight: 44, marginBottom: 14 },
  albumIntro: { marginBottom: 24, alignItems: "flex-end" },
  albumMeta: { fontSize: 13, lineHeight: 18, marginTop: 6 },
  count: { textAlign: "center", fontSize: 14, marginTop: 16 },
  endnote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginTop: 28,
    paddingTop: 17,
    borderTopWidth: 1,
  },
});
