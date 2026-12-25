import Svg, { Path } from "react-native-svg";
import shapes from "./icons.json";

export type IconName = keyof typeof shapes;
export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      {shapes[name].map((path) => (
        <Path key={path} d={path} />
      ))}
    </Svg>
  );
}
/** Un trazo suelto que no está en el juego de iconos. */
export function LineIcon({
  path,
  color,
  size,
  strokeWidth,
}: {
  path: string;
  color: string;
  size: number;
  strokeWidth: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
