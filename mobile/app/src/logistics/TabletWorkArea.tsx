import { type ReactNode, useState } from "react";
import { useWindowDimensions, View } from "react-native";

/** Two related tasks stay together; narrow panes and larger text retain their reading order. */
export function TabletWorkArea({
  first,
  second,
  compact,
  firstShare = 0.42,
}: {
  first: ReactNode;
  second?: ReactNode;
  compact?: ReactNode;
  firstShare?: number;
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
