import type { ReactNode } from "react";
import { Elemento } from "@/shared/brand";

/** Una dirección que no lleva a nada: qué pasó y, en `children`, por dónde seguir. */
export function DeadEnd({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col items-start justify-center gap-6 px-4 py-16">
      <Elemento kind="destello" className="size-16 text-oe-orange" />
      <h1 className="text-display-lg">{title}</h1>
      {children}
    </main>
  );
}
