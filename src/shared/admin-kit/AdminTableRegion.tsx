import type { ReactNode } from "react";

/** Las matrices comparativas conservan columnas; su desplazamiento también admite teclado. */
export function AdminTableRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: región desplazable accesible con teclado
      tabIndex={0}
      className="admin-matrix min-w-0 overflow-x-auto"
    >
      {children}
    </section>
  );
}
