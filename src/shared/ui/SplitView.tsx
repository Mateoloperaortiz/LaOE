import type { ReactNode } from "react";

// Vista dividida (ADR-159): la lista y el detalle abierto, lado a lado desde 1280 px. `narrow` dice
// cuál va angosto: `detail`, una tabla ancha con una vista rápida, como Personas; `list`, una
// bandeja con el detalle grande, como la Mesa.

const COLUMNS = {
  detail: "xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]",
  list: "xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]",
} as const;

export function SplitView({
  list,
  detail,
  narrow = "detail",
  className = "",
}: {
  list: ReactNode;
  detail?: ReactNode;
  narrow?: keyof typeof COLUMNS;
  className?: string;
}) {
  return (
    <div
      className={`min-w-0 ${detail ? `xl:grid xl:items-start xl:gap-4 ${COLUMNS[narrow]}` : ""} ${className}`.trim()}
    >
      <div className="min-w-0">{list}</div>
      {detail ?? null}
    </div>
  );
}
