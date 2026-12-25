import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import type { Row } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { Label, useColors } from "./theme";

export function GamePreview({ slug, tablet = false }: { slug: string; tablet?: boolean }) {
  const navy = "#001f3e",
    blue = "#94b6f0",
    sky = "#d4dff0",
    cream = "#f6f8ed",
    yellow = "#ffd84b";
  const squares = slug === "sudoku" ? 9 : slug === "2048" ? 4 : 5;
  return (
    <Svg
      width={tablet ? 80 : 64}
      height={tablet ? 72 : 64}
      viewBox="0 0 64 64"
      preserveAspectRatio={tablet ? "none" : "xMidYMid meet"}
      accessible={false}
    >
      <Rect width={64} height={64} rx={10} fill={sky} />
      {slug === "panal"
        ? [
            [23, 17],
            [41, 17],
            [14, 32],
            [32, 32],
            [50, 32],
            [23, 47],
            [41, 47],
          ].map(([x, y], i) => (
            <Path
              key={`${x},${y}`}
              d={`M${x - 8} ${y}l4 -7h8l4 7-4 7h-8z`}
              fill={i === 3 ? yellow : blue}
            />
          ))
        : Array.from({ length: squares }, (_, i) => {
            const cols = slug === "sudoku" ? 3 : slug === "2048" ? 2 : 5;
            const size = slug === "sudoku" ? 16 : slug === "2048" ? (tablet ? 19 : 23) : 9;
            const offset = slug === "wordle" ? 6 : tablet && slug === "2048" ? 12 : 7;
            const x = offset + (i % cols) * (size + 1),
              y =
                (slug === "wordle" ? (tablet ? 22 : 28) : offset) +
                Math.floor(i / cols) * (size + 1);
            const height = tablet && slug === "wordle" ? 20 : size;
            let fill = slug === "2048" && i === 3 ? yellow : cream;
            if (slug === "wordle") {
              const accent = tablet ? i === 2 : i < 2;
              fill = accent ? yellow : tablet ? navy : cream;
            }
            const num =
              slug === "2048" ? [2, 4, 8, 16][i] : slug === "sudoku" && i % 2 === 0 ? i + 1 : null;
            const tile = (
              <>
                <Rect width={size} height={height} rx={2} fill={fill} />
                {num && (
                  <SvgText
                    x={size / 2}
                    y={size * 0.71}
                    textAnchor="middle"
                    fontSize={size * 0.49}
                    fontWeight="bold"
                    fill={navy}
                  >
                    {num}
                  </SvgText>
                )}
              </>
            );
            return tablet ? (
              <G key={`${x},${y}`} transform={`translate(${x} ${y})`}>
                {tile}
              </G>
            ) : (
              <Svg key={`${x},${y}`} x={x} y={y} width={size} height={height}>
                {tile}
              </Svg>
            );
          })}
    </Svg>
  );
}
export function GameCard({
  row,
  title,
  open,
  hero,
}: {
  row: Row;
  title: string;
  open: (path: string) => void;
  hero: boolean;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const path = row.href;
  if (!path) return null;
  if (hero)
    return (
      <View
        style={{
          borderRadius: 16,
          backgroundColor: "#001f3e",
          padding: 24,
          gap: 16,
          marginBottom: 22,
        }}
      >
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={{
            height: width >= 700 ? 125 : 110,
            flexDirection: "row",
            gap: 9,
            justifyContent: "flex-end",
          }}
        >
          {["#94b6f0", "#ffd84b", "#eba15e"].map((col, i) => (
            <View
              key={col}
              style={{
                width: width >= 700 ? 75 : 55,
                height: [84, 100, 68][i],
                marginTop: [5, 22, 2][i],
                backgroundColor: col,
                borderRadius: 8,
              }}
            />
          ))}
        </View>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: "Sofia",
            color: "#f6f6f6",
            fontSize: 46,
            lineHeight: 49,
            maxWidth: 360,
          }}
        >
          {title}
        </Text>
        <Label color="#d4dff0">{row.detail}</Label>
        <Pressable
          accessibilityRole="button"
          onPress={() => open(path)}
          style={{
            alignSelf: "flex-start",
            minHeight: 48,
            gap: 8,
            paddingHorizontal: 20,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
            backgroundColor: "#ffd84b",
            borderRadius: 24,
          }}
        >
          <Label kind="card" color="#001f3e">
            {row.title}
          </Label>
          <Icon name="ChevronRight" color="#001f3e" size={18} />
        </Pressable>
        <Label kind="secondary" color="#d4dff0">
          {t("T-3491")}
        </Label>
        {row.meta && (
          <View
            style={{
              alignSelf: "flex-start",
              backgroundColor: "#d4dff0",
              borderRadius: 12,
              paddingHorizontal: 10,
              paddingVertical: 3,
            }}
          >
            <Label kind="label" color="#001f3e">
              {row.meta}
            </Label>
          </View>
        )}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => open(path)}
      style={{
        flexDirection: "row",
        gap: 14,
        alignItems: "center",
        borderBottomColor: c.line,
        borderBottomWidth: 1,
        paddingVertical: 14,
      }}
    >
      <GamePreview slug={path.split("/").at(-1) ?? ""} />
      <View style={{ flex: 1, gap: 5 }}>
        <Label kind="section">{row.title}</Label>
        {row.detail && <Label kind="secondary">{row.detail}</Label>}
        {row.meta && (
          <View
            style={{
              alignSelf: "flex-start",
              backgroundColor: c.selected,
              paddingVertical: 3,
              paddingHorizontal: 10,
              borderRadius: 14,
            }}
          >
            <Label kind="label">{row.meta}</Label>
          </View>
        )}
      </View>
      <Icon name="ChevronRight" size={17} color={c.ink} />
    </Pressable>
  );
}
