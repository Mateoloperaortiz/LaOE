import type { ReactNode } from "react";

const GAP = { 2: "flex flex-col gap-2", 3: "flex flex-col gap-3", 4: "flex flex-col gap-4" };

/** Un apartado de una pantalla de Mi OE, con su título; `display` lo pone en la letra de los carteles. */
export function Section({
  id,
  title,
  gap = 2,
  display = false,
  children,
}: {
  id: string;
  title: ReactNode;
  gap?: keyof typeof GAP;
  display?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={GAP[gap]}>
      <h2 id={id} className={display ? "text-display-md" : "titulo-seccion"}>
        {title}
      </h2>
      {children}
    </section>
  );
}
