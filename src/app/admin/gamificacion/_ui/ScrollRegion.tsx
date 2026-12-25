import type { ReactNode } from "react";

export function ScrollRegion({ children }: { children: ReactNode }) {
  return (
    <div
      // biome-ignore lint/a11y/noNoninteractiveTabindex: región desplazable que debe poder recorrerse con teclado
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo"
    >
      {children}
    </div>
  );
}
