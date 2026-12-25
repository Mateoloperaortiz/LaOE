import { useEffect, useRef } from "react";
import type { FlatList } from "react-native";
import type { Line } from "./lines";

/** Lleva la lista a una sección; si esa línea aún no está medida, se acerca y reintenta. */
export function useLineScroll(lines: Line[], focused: boolean) {
  const list = useRef<FlatList<Line>>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  useEffect(() => {
    if (focused) attempts.current = 0;
    return () => clearTimeout(retry.current);
  }, [focused]);
  const scrollTo = (index: number) => list.current?.scrollToIndex({ index, animated: true });
  const cancelRetry = () => clearTimeout(retry.current);
  return {
    list,
    cancelRetry,
    reset() {
      cancelRetry();
      attempts.current = 0;
    },
    toSection(id: string) {
      const index = lines.findIndex((line) => line.section.id === id);
      if (index >= 0) scrollTo(index);
    },
    onFailed({ index, averageItemLength }: { index: number; averageItemLength: number }) {
      list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
      if (attempts.current >= 4 || index >= lines.length) return;
      attempts.current += 1;
      cancelRetry();
      retry.current = setTimeout(() => scrollTo(index), 150);
    },
  };
}
export type LineScroll = ReturnType<typeof useLineScroll>;
