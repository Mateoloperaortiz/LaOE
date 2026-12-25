import type { ComponentProps, ReactNode } from "react";

/** Un dato de los presupuestos con su rótulo encima. */
export function LabeledInput({ label, ...input }: { label: ReactNode } & ComponentProps<"input">) {
  return (
    <label className="grid gap-1">
      {label}
      <input className="campo w-full" {...input} />
    </label>
  );
}
