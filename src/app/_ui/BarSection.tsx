import type { ComponentProps, ReactNode } from "react";
import { BarraTitulo } from "@/shared/brand";

const GAP = {
  4: "flex flex-col gap-4",
  5: "flex flex-col gap-5",
  6: "flex flex-col gap-6",
  8: "flex flex-col gap-8",
};

/** Un apartado con la barra de color de la marca detrás de su título. */
export function BarSection({
  id,
  title,
  color,
  gap = 6,
  children,
}: {
  id: string;
  title: string;
  color: NonNullable<ComponentProps<typeof BarraTitulo>["color"]>;
  gap?: keyof typeof GAP;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={GAP[gap]}>
      <BarraTitulo color={color} className="self-start">
        <span id={id}>{title}</span>
      </BarraTitulo>
      {children}
    </section>
  );
}
