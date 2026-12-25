import { type ReactNode, useState } from "react";
import { useWindowDimensions, View } from "react-native";

/** Dos tareas relacionadas van juntas; en un panel angosto o con texto grande conservan su orden. */
export function TabletWorkArea({
  first,
  second,
  compact,
  firstShare,
}: {
  first: ReactNode;
  second?: ReactNode;
  compact?: ReactNode;
  firstShare: number;
}) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const paired = !!second && width >= 680 * Math.max(1, fontScale);
  const firstWidth = Math.round((width - 16) * firstShare);
  return (
    <View
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={{
        flexDirection: paired ? "row" : "column",
        alignItems: paired ? "flex-start" : "stretch",
        gap: 16,
      }}
    >
      {!paired && compact ? (
        compact
      ) : (
        <>
          <View style={[{ gap: 12 }, paired && { width: firstWidth }]}>{first}</View>
          {second && (
            <View style={[{ gap: 12 }, paired && { width: width - firstWidth - 16 }]}>
              {second}
            </View>
          )}
        </>
      )}
    </View>
  );
}
