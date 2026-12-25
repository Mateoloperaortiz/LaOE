import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { emblemPaths } from "../../../src/shared/brand/emblem-paths";
import type { Row } from "./api";
import { twoDigits } from "./dates";
import { brand, Label, useColors } from "./theme";

const levelColors = [brand.blue, brand.yellow, brand.orange] as const;
export function Emblem({ emblem }: { emblem: NonNullable<Row["emblem"]> }) {
  const c = useColors();
  const shape = emblemPaths[emblem.element];
  const color = emblem.unlocked ? (levelColors[emblem.level - 1] ?? levelColors[0]) : c.muted;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 56, height: 54 }}
    >
      <Svg width={46} height={46} viewBox="0 0 100 100">
        <Path
          d={shape.d}
          stroke={shape.strokeWidth ? color : "none"}
          strokeWidth={shape.strokeWidth}
          fill={shape.strokeWidth ? "none" : color}
          strokeLinecap="round"
        />
      </Svg>
      <Label
        style={{
          position: "absolute",
          right: 0,
          bottom: 0,
          fontSize: 20,
          lineHeight: 24,
          fontFamily: "SofiaNumeral",
        }}
      >
        {twoDigits(emblem.level)}
      </Label>
    </View>
  );
}
