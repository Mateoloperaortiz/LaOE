import { Elemento } from "@/shared/brand";

/** El recuadro del portal cuando todavía no hay qué mostrar. */
export function Notice({ children }: { children: string }) {
  return (
    <div className="flex max-w-2xl items-center gap-6 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-6 textura-granito">
      <Elemento kind="destello" className="size-12 shrink-0 text-oe-orange" />
      <p className="text-lg">{children}</p>
    </div>
  );
}
