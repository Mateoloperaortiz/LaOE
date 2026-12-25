import { type ComponentProps, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import Svg, { Path } from "react-native-svg";
import { emblemPaths } from "../../../src/shared/brand/emblem-paths";
import { feedVariant } from "../../../src/shared/brand/feed";
import type { Row, Section } from "./api";
import { PrivateImage } from "./Media";
import { Scanner } from "./Scanner";
import { type Button, Card, Label, useColors } from "./theme";

const navy = "#001f3e";
const paper = "#f6f6f6";
const posterColors = { azul: "#94b6f0", amarillo: "#ffd84b", naranja: "#ff881b", navy };
const isotipo = require("../assets/isotipo.png");

function TabletButton({
  label,
  onPress,
  secondary,
  disabled,
  busy,
  accessibilityLabel,
}: ComponentProps<typeof Button>) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? c.subtle : c.action,
          opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {busy && <ActivityIndicator color={secondary ? c.ink : c.onAction} />}
      <Label kind="card" color={secondary ? c.ink : c.onAction} style={styles.buttonLabel}>
        {label}
      </Label>
    </Pressable>
  );
}

function PosterMark({ color, large = false }: { color: string; large?: boolean }) {
  return (
    <Image
      accessible={false}
      importantForAccessibility="no"
      pointerEvents="none"
      source={isotipo}
      resizeMode="contain"
      style={[styles.mark, large ? styles.carnetMark : styles.yearMark, { tintColor: color }]}
    />
  );
}

function Carnet({ section, row }: { section: Section; row: Row & { qr: string } }) {
  return (
    <View style={[styles.poster, styles.carnet]}>
      <PosterMark large color={paper} />
      {section.title && (
        <Label kind="label" color={paper} style={styles.eyebrow}>
          {section.title}
        </Label>
      )}
      <Label kind="section" color={paper}>
        {row.title}
      </Label>
      {row.detail && (
        <Label color={paper} style={styles.lead}>
          {row.detail}
        </Label>
      )}
      <View style={styles.figure}>
        <View accessible accessibilityRole="image" accessibilityLabel={row.title}>
          <QRCode
            value={row.qr}
            size={224}
            ecl="M"
            quietZone={4}
            color="#000"
            backgroundColor="#fff"
          />
        </View>
        {row.meta && (
          <Label color={navy} style={styles.caption}>
            {row.meta}
          </Label>
        )}
      </View>
    </View>
  );
}

export function TabletAlumniNotice({ text }: { text: string }) {
  const c = useColors();
  return (
    <Card style={[styles.notice, { backgroundColor: c.panel, borderColor: c.line }]}>
      <Label color={c.body}>{text}</Label>
    </Card>
  );
}

function AlumniYear({ section, index }: { section: Section; index: number }) {
  const c = useColors();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const columns = Math.max(
    1,
    Math.min(screenWidth >= 1024 ? 3 : 2, Math.floor((width + 16) / (255 * fontScale + 16))),
  );
  const cardWidth = width > 0 ? (width - 16 * (columns - 1)) / columns : "100%";
  const variant = feedVariant(index);
  const ink = variant === "navy" ? paper : navy;
  return (
    <View style={styles.year} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.poster, { backgroundColor: posterColors[variant] }]}>
        <PosterMark color={ink} />
        <Label kind="section" color={ink}>
          {section.title}
        </Label>
        <Label color={ink} style={styles.lead}>
          {section.rows.map((row) => row.title).join(" · ")}
        </Label>
      </View>
      <View style={styles.grid}>
        {section.rows.map((row) => (
          <Card key={row.id} style={[styles.personCard, { width: cardWidth, borderColor: c.line }]}>
            <View style={styles.person}>
              {row.image && <PrivateImage path={row.image} label={row.title} avatar />}
              <View style={styles.nameAndTerm}>
                <Label kind="card" color={c.body} style={styles.personName}>
                  {row.title}
                </Label>
                {row.meta && <Label kind="secondary">{row.meta}</Label>}
              </View>
            </View>
            {row.detail && <Label kind="secondary">{row.detail}</Label>}
          </Card>
        ))}
      </View>
    </View>
  );
}

export function usesTabletMemberCard(path: string, section: Section) {
  const [row] = section.rows;
  if (path === "/app/asistencia" && section.rows.length === 1)
    return (
      (section.id === "scanner" && row.id === "instructions") ||
      (section.id === "card" && row.href === "/app/carnet" && !row.action)
    );
  if (path.split("?")[0] === "/app/carnet")
    return section.id === "card" && section.rows.length === 1 && !!row.qr;
  if (path === "/app/egresados")
    return (
      (section.id === "empty" && section.rows.length === 1) ||
      (/^\d{4}$/.test(section.id) &&
        section.rows.every((person) => person.avatar && !person.href && !person.action))
    );
  return false;
}

export function TabletMemberCard({
  path,
  section,
  sections,
  open,
  focused,
}: {
  path: string;
  section: Section;
  sections: Section[];
  open: (path: string) => void;
  focused: boolean;
}) {
  const c = useColors();
  const [row] = section.rows;
  if (path === "/app/asistencia")
    return (
      <Card style={[styles.attendance, { borderColor: c.line }]}>
        <Label kind="section">{section.title}</Label>
        <Label kind="secondary">{row.detail ?? row.title}</Label>
        {section.id === "scanner" ? (
          focused && <Scanner open={open} inline Control={TabletButton} />
        ) : (
          <TabletButton label={row.title} secondary onPress={() => row.href && open(row.href)} />
        )}
      </Card>
    );
  if (row?.qr) return <Carnet section={section} row={{ ...row, qr: row.qr }} />;
  if (section.id === "empty")
    return (
      <Card style={[styles.empty, { backgroundColor: c.panel, borderColor: c.line }]}>
        <Svg width={48} height={48} viewBox="0 0 100 100" accessible={false}>
          <Path d={emblemPaths.estrella.d} fill="#ffd84b" />
        </Svg>
        <Label style={styles.emptyText}>{row.title}</Label>
      </Card>
    );
  return <AlumniYear section={section} index={sections.indexOf(section)} />;
}

const styles = StyleSheet.create({
  attendance: { padding: 20, gap: 12, borderWidth: 1 },
  button: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 14,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLabel: { fontSize: 15, lineHeight: 21, textAlign: "center", flexShrink: 1 },
  poster: { position: "relative", overflow: "hidden", borderRadius: 20, padding: 24, gap: 16 },
  carnet: { backgroundColor: navy, borderWidth: 1, borderColor: navy },
  mark: { position: "absolute", opacity: 0.1 },
  yearMark: { width: 240, height: 240, right: "-18%", bottom: "-36%" },
  carnetMark: { width: 460, height: 460, right: "-8%", bottom: "-24%" },
  eyebrow: { fontSize: 13, lineHeight: 20 },
  lead: { fontSize: 18, lineHeight: 28 },
  figure: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
    maxWidth: "100%",
    marginTop: 32,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  caption: { fontFamily: "Jakarta600", fontSize: 14, lineHeight: 20 },
  notice: { width: "100%", maxWidth: 761, padding: 16, borderRadius: 12, borderWidth: 1 },
  year: { gap: 24 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  personCard: { gap: 12, borderWidth: 1 },
  person: { flexDirection: "row", alignItems: "center", gap: 16 },
  nameAndTerm: { flex: 1 },
  personName: { fontSize: 18, lineHeight: 25 },
  empty: { flexDirection: "row", gap: 24, alignItems: "center", borderWidth: 1, padding: 24 },
  emptyText: { flex: 1, fontSize: 18, lineHeight: 28 },
});
