import type { ReactNode } from "react";
import { formatDate } from "@/shared/lib/dates";

/** Un día «AAAA-MM-DD», que no tiene hora, como fecha para mostrar. */
export function formatDay(day: string): string {
  return formatDate(new Date(`${day}T12:00:00Z`));
}

export function FactList({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">{children}</dl>;
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-tinta-secundaria">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
