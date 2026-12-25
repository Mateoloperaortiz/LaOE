import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import type { Row } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { Label, useColors } from "./theme";

const navy = "#001f3e";
const blue = "#94b6f0";
const sky = "#d4dff0";
const cream = "#f6f8ed";
const yellow = "#ffd84b";

type Board = {
  columns: number;
  size: number;
  height?: number;
  left: number;
  top: number;
  tiles: { fill: string; label?: number }[];
};

function previewBoard(slug: string, tablet: boolean): Board {
  switch (slug) {
    case "sudoku":
      return {
        columns: 3,
        size: 16,
        left: 7,
        top: 7,
        tiles: Array.from({ length: 9 }, (_, i) => ({
          fill: cream,
          label: i % 2 === 0 ? i + 1 : undefined,
        })),
      };
    case "2048": {
      const edge = tablet ? 12 : 7;
      return {
        columns: 2,
        size: tablet ? 19 : 23,
        left: edge,
        top: edge,
        tiles: [2, 4, 8, 16].map((label) => ({ fill: label === 16 ? yellow : cream, label })),
      };
    }
    case "wordle":
      return {
        columns: 5,
        size: 9,
        height: tablet ? 20 : 9,
        left: 6,
        top: tablet ? 22 : 28,
        tiles: (tablet
          ? [navy, navy, yellow, navy, navy]
          : [yellow, yellow, cream, cream, cream]
        ).map((fill) => ({ fill })),
      };
    default:
      return { columns: 5, size: 9, left: 7, top: 7, tiles: Array(5).fill({ fill: cream }) };
  }
}

const honeycomb = [
  [23, 17],
  [41, 17],
  [14, 32],
  [32, 32],
  [50, 32],
  [23, 47],
  [41, 47],
];

function Honeycomb() {
  return honeycomb.map(([x, y], i) => (
    <Path
      key={`${x},${y}`}
      d={`M${x - 8} ${y}l4 -7h8l4 7-4 7h-8z`}
      fill={i === 3 ? yellow : blue}
    />
  ));
}

function BoardTiles({ slug, tablet }: { slug: string; tablet: boolean }) {
  const { columns, size, height = size, left, top, tiles } = previewBoard(slug, tablet);
  return tiles.map(({ fill, label }, i) => {
    const x = left + (i % columns) * (size + 1);
    const y = top + Math.floor(i / columns) * (size + 1);
    const tile = (
      <>
        <Rect width={size} height={height} rx={2} fill={fill} />
        {label && (
          <SvgText
            x={size / 2}
            y={size * 0.71}
            textAnchor="middle"
            fontSize={size * 0.49}
            fontWeight="bold"
            fill={navy}
          >
            {label}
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
  });
}

export function GamePreview({
  href,
  tablet = false,
}: {
  href: string | undefined;
  tablet?: boolean;
}) {
  const slug = href?.split("/").at(-1) ?? "";
  return (
    <Svg
      width={tablet ? 80 : 64}
      height={tablet ? 72 : 64}
      viewBox="0 0 64 64"
      preserveAspectRatio={tablet ? "none" : "xMidYMid meet"}
      accessible={false}
    >
      <Rect width={64} height={64} rx={10} fill={sky} />
      {slug === "panal" ? <Honeycomb /> : <BoardTiles slug={slug} tablet={tablet} />}
    </Svg>
  );
}

type GameProps = { row: Row; open: (path: string) => void };

/** El juego del día, en grande. */
export function GameHero({ row, title, open }: GameProps & { title: string }) {
  const { width } = useWindowDimensions();
  const wide = width >= 700;
  return (
    <View
      style={{
        borderRadius: 16,
        backgroundColor: navy,
        padding: 24,
        gap: 16,
        marginBottom: 22,
      }}
    >
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          height: wide ? 125 : 110,
          flexDirection: "row",
          gap: 9,
          justifyContent: "flex-end",
        }}
      >
        {[blue, yellow, "#eba15e"].map((col, i) => (
          <View
            key={col}
            style={{
              width: wide ? 75 : 55,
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
      <Label color={sky}>{row.detail}</Label>
      <Pressable
        accessibilityRole="button"
        onPress={() => row.href && open(row.href)}
        style={{
          alignSelf: "flex-start",
          minHeight: 48,
          gap: 8,
          paddingHorizontal: 20,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          backgroundColor: yellow,
          borderRadius: 24,
        }}
      >
        <Label kind="card" color={navy}>
          {row.title}
        </Label>
        <Icon name="ChevronRight" color={navy} size={18} />
      </Pressable>
      <Label kind="secondary" color={sky}>
        {t("T-3491")}
      </Label>
      {row.meta && (
        <View
          style={{
            alignSelf: "flex-start",
            backgroundColor: sky,
            borderRadius: 12,
            paddingHorizontal: 10,
            paddingVertical: 3,
          }}
        >
          <Label kind="label" color={navy}>
            {row.meta}
          </Label>
        </View>
      )}
    </View>
  );
}

export function GameRow({ row, open }: GameProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => row.href && open(row.href)}
      style={{
        flexDirection: "row",
        gap: 14,
        alignItems: "center",
        borderBottomColor: c.line,
        borderBottomWidth: 1,
        paddingVertical: 14,
      }}
    >
      <GamePreview href={row.href} />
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
