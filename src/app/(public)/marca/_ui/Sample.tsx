import type { ComponentProps, ReactNode } from "react";
import { BarraTitulo } from "@/shared/brand";

/** Un apartado del muestrario: su barra de título y las piezas. */
export function Sample({
  color,
  title,
  children,
}: {
  color: NonNullable<ComponentProps<typeof BarraTitulo>["color"]>;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-6">
      <BarraTitulo color={color} className="self-start">
        {title}
      </BarraTitulo>
      {children}
    </section>
  );
}
