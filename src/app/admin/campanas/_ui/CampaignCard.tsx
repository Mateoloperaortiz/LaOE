import type { ReactNode } from "react";
import { BarraTitulo } from "@/shared/brand";

export function CampaignCard({
  id,
  title,
  color,
  children,
}: {
  id: string;
  title: string;
  color: "amarillo" | "naranja" | "azul";
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-xl border border-borde bg-fondo p-4 sm:p-5"
    >
      <BarraTitulo color={color} className="self-start">
        <span id={id}>{title}</span>
      </BarraTitulo>
      {children}
    </section>
  );
}

/** Un dato con su rótulo pequeño encima; va dentro de un `<dl>`. */
export function CampaignFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="eyebrow text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function CampaignAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="inline-block self-start rounded-lg bg-oe-orange px-2 py-1 text-sm text-oe-navy"
    >
      {children}
    </p>
  );
}
