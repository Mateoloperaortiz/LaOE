import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { Row, Screen, Section } from "./api";
import { t, tList } from "./copy";
import { Emblem } from "./Emblem";
import { GamePreview } from "./GameCatalogue";
import { Icon } from "./Icon";
import { Label, useColors } from "./theme";

type Kind = "games" | "profile";
type Open = (href: string) => void;
const navy = "#001f3e";
const sky = "#d4dff0";
const yellow = "#ffd84b";

function Arrow({ color }: { color: string }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" accessible={false}>
      <Path
        d="M5 12h14m-7-7 7 7-7 7"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TabletGamesHeader({ screen, open }: { screen: Screen; open: Open }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <View style={{ flexGrow: 1, flexBasis: 300, gap: 10 }}>
        {screen.eyebrow && (
          <Label kind="label" color={c.muted}>
            {screen.eyebrow}
          </Label>
        )}
        <Label kind="title">{screen.title}</Label>
        {screen.subtitle && <Label kind="secondary">{screen.subtitle}</Label>}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {screen.links?.map((link) => (
          <Pressable
            key={link.id}
            accessibilityRole="link"
            onPress={() => open(link.href)}
            style={({ pressed }) => ({
              minHeight: 44,
              paddingHorizontal: 16,
              gap: 8,
              flexDirection: "row",
              alignItems: "center",
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 24,
              backgroundColor: pressed ? c.subtle : "transparent",
            })}
          >
            <Label kind="label">{link.title}</Label>
            <Arrow color={c.ink} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function GameStatus({ value }: { value: string }) {
  const [available, credited] = tList("T-2623");
  const backgroundColor = value === credited ? yellow : value === available ? sky : "#f6f6f6";
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 16,
        paddingHorizontal: 11,
        paddingVertical: 4,
        backgroundColor,
      }}
    >
      <Label kind="label" color={navy}>
        {value}
      </Label>
    </View>
  );
}

function ColorArt({ wide }: { wide: boolean }) {
  const height = wide ? 240 : 126;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height,
        flex: wide ? 1 : undefined,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: wide ? "center" : "flex-end",
        gap: 10,
      }}
    >
      {[
        { color: "#94b6f0", fraction: 0.74, offset: -12 },
        { color: yellow, fraction: 0.88, offset: 18 },
        { color: "#eba15e", fraction: 0.58, offset: -26 },
      ].map(({ color, fraction, offset }) => (
        <View
          key={color}
          style={{
            backgroundColor: color,
            width: wide ? "28%" : "23%",
            maxWidth: wide ? undefined : 85,
            borderRadius: wide ? 12 : 8,
            height: height * fraction,
            transform: [{ translateY: offset }],
          }}
        />
      ))}
    </View>
  );
}

function ColorFeature({
  row,
  title,
  wide,
  open,
}: {
  row: Row;
  title: string;
  wide: boolean;
  open: Open;
}) {
  return (
    <View
      style={{
        padding: wide ? 32 : 24,
        borderRadius: 16,
        backgroundColor: navy,
        flexDirection: wide ? "row" : "column-reverse",
        gap: wide ? 32 : 12,
        alignItems: wide ? "center" : "stretch",
      }}
    >
      <View style={{ flex: wide ? 1.12 : undefined, alignItems: "flex-start" }}>
        <Text
          accessibilityRole="header"
          style={{
            color: "#f6f6f6",
            fontFamily: "Sofia",
            fontSize: wide ? 60 : 52,
            lineHeight: wide ? 59 : 52,
            marginTop: wide ? 18 : 6,
            maxWidth: wide ? 257 : 300,
          }}
        >
          {title}
        </Text>
        {row.detail && (
          <Label kind="secondary" color={sky} style={{ marginTop: 16, maxWidth: 245 }}>
            {row.detail}
          </Label>
        )}
        {row.href && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={row.title}
            onPress={() => row.href && open(row.href)}
            style={({ pressed }) => ({
              minHeight: 48,
              paddingHorizontal: 20,
              marginTop: 24,
              borderRadius: 24,
              backgroundColor: pressed ? "#ffe279" : yellow,
              flexDirection: "row",
              gap: 9,
              alignItems: "center",
            })}
          >
            <Label kind="card" color={navy} style={{ fontSize: 14 }}>
              {row.title}
            </Label>
            <Arrow color={navy} />
          </Pressable>
        )}
        <Label
          kind="secondary"
          color="#b2c6e8"
          style={{ marginTop: 16, fontSize: 12, lineHeight: 18 }}
        >
          {t("T-3491")}
        </Label>
        {row.meta && (
          <View style={{ marginTop: 12 }}>
            <GameStatus value={row.meta} />
          </View>
        )}
      </View>
      <ColorArt wide={wide} />
    </View>
  );
}

function GamesSection({ section, open, width }: { section: Section; open: Open; width: number }) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const wide = width >= 640 * Math.max(1, fontScale);
  if (section.id === "color")
    return (
      <View style={{ gap: 16 }}>
        {section.rows.map((row) => (
          <ColorFeature
            key={row.id}
            row={row}
            title={section.title ?? row.title}
            wide={wide}
            open={open}
          />
        ))}
      </View>
    );
  return (
    <View>
      {section.title && <Label kind="section">{section.title}</Label>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 32 }}>
        {section.rows.map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="link"
            disabled={!row.href}
            onPress={() => row.href && open(row.href)}
            style={({ pressed }) => ({
              width: wide ? (width - 32) / 2 : "100%",
              minWidth: 0,
              alignItems: "center",
              flexDirection: "row",
              gap: wide ? 17 : 12,
              paddingVertical: 20,
              borderBottomWidth: 1,
              borderColor: c.line,
              opacity: pressed ? 0.72 : 1,
            })}
          >
            <GamePreview slug={row.href?.split("/").at(-1) ?? ""} tablet />
            <View style={{ flex: 1, gap: 6 }}>
              <Label kind="section" style={{ fontSize: 19 }}>
                {row.title}
              </Label>
              {row.detail && (
                <Label kind="secondary" style={{ fontSize: 13, lineHeight: 19 }}>
                  {row.detail}
                </Label>
              )}
              {row.meta && <GameStatus value={row.meta} />}
            </View>
            <Arrow color={c.ink} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ProfileLink({ row, open }: { row: Row; open: Open }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => row.href && open(row.href)}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        minHeight: 44,
        justifyContent: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Label kind="card" style={{ textDecorationLine: "underline", fontSize: 14 }}>
        {row.title}
      </Label>
    </Pressable>
  );
}

function ProfileSection({ section, open }: { section: Section; open: Open }) {
  const recognitions = section.id === "badges" || section.id === "applause";
  return (
    <View style={{ gap: 8 }}>
      {section.title && <Label kind="section">{section.title}</Label>}
      {recognitions ? (
        <Recognitions section={section} open={open} />
      ) : (
        <LinkCard rows={section.rows} open={open} />
      )}
    </View>
  );
}

function Recognitions({ section, open }: { section: Section; open: Open }) {
  const c = useColors();
  const links = section.rows.filter((row) => row.href);
  const items = section.rows.filter((row) => !row.href);
  return (
    <View style={{ gap: 4 }}>
      {section.id === "badges" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {items.map((row) => (
            <View key={row.id} style={{ width: 96, alignItems: "center", gap: 4 }}>
              {row.emblem && <Emblem emblem={row.emblem} />}
              <Label kind="secondary" color={c.body} style={{ textAlign: "center" }}>
                {row.title}
              </Label>
            </View>
          ))}
        </View>
      ) : (
        items.map((row) =>
          row.id === "empty" ? (
            <Label key={row.id} kind="secondary">
              {row.title}
            </Label>
          ) : (
            <View
              key={row.id}
              style={{ padding: 12, backgroundColor: c.surface, borderRadius: 16 }}
            >
              <Label kind="card">{row.title}</Label>
              {row.detail && <Label>{row.detail}</Label>}
            </View>
          ),
        )
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 8 }}>
        {links.map((row) => (
          <ProfileLink key={row.id} row={row} open={open} />
        ))}
      </View>
    </View>
  );
}

function LinkCard({ rows, open }: { rows: Row[]; open: Open }) {
  const c = useColors();
  return (
    <View
      style={{
        padding: 4,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.surface,
        boxShadow: c.dark
          ? undefined
          : "0 1px 2px rgba(0,31,62,.04), 0 12px 32px rgba(0,31,62,.07)",
      }}
    >
      {rows.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="link"
          disabled={!row.href}
          onPress={() => row.href && open(row.href)}
          style={({ pressed }) => ({
            minHeight: 48,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 14,
            flexDirection: "row",
            gap: 12,
            alignItems: "center",
            backgroundColor: pressed ? c.subtle : "transparent",
          })}
        >
          <View style={{ flex: 1 }}>
            <Label kind="card">{row.title}</Label>
            {row.detail && <Label kind="secondary">{row.detail}</Label>}
          </View>
          {row.href && <Icon name="ChevronRight" color={c.muted} size={16} />}
        </Pressable>
      ))}
    </View>
  );
}

export function isTabletCatalogueSection(kind: Kind, section: Section) {
  // Los formularios y los destinos del navegador se quedan como filas, que saben ejecutarlos.
  if (section.link || section.description || section.rows.some((row) => row.action || row.browser))
    return false;
  return kind === "games"
    ? section.id === "color" || section.id === "catalogue"
    : ["badges", "applause", "participation", "community", "account"].includes(section.id);
}

export function TabletCatalogueSection({
  kind,
  section,
  open,
  width,
}: {
  kind: Kind;
  section: Section;
  open: Open;
  width: number;
}) {
  return (
    <View style={{ marginBottom: 32 }}>
      {kind === "games" ? (
        <GamesSection section={section} open={open} width={width} />
      ) : (
        <ProfileSection section={section} open={open} />
      )}
    </View>
  );
}
