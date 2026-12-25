import type { ComponentProps } from "react";

/** Un texto largo con su rótulo. */
export function LabeledText({ label, ...text }: { label: string } & ComponentProps<"textarea">) {
  return (
    <label>
      {label}
      <textarea className="campo w-full" {...text} />
    </label>
  );
}
