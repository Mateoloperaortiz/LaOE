import type { ReactNode } from "react";

/** Un control con su rótulo pequeño encima; la etiqueta lo envuelve, así que no pide `id`. */
export function LabeledField({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega en `children`
    <label className="flex flex-col gap-1">
      <span className="eyebrow text-xs">{label}</span>
      {children}
    </label>
  );
}

/** El mismo rótulo para un control que ya tiene `id`. */
export function LabeledControl({
  id,
  label,
  children,
}: {
  id: string;
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}
