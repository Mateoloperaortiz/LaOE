import type { ComponentProps } from "react";
import { AdminField, adminFieldClass } from "@/shared/admin-kit/AdminFields";
import type { FilterOption } from "@/shared/admin-kit/types";

/** Un campo obligatorio que arranca en un guion que no se puede elegir. */
export function RequiredSelect({
  id,
  label,
  options,
  ...select
}: Omit<ComponentProps<"select">, "className" | "children" | "required"> & {
  id: string;
  label: string;
  options: readonly FilterOption[];
}) {
  return (
    <AdminField id={id} label={label}>
      <select id={id} name={id} {...select} required className={adminFieldClass}>
        <option value="" disabled>
          —
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </AdminField>
  );
}
