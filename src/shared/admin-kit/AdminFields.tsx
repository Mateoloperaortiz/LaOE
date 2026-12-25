import { Children, cloneElement, isValidElement, type ReactNode } from "react";

/** El control que va dentro de un `AdminField` o de un formulario plano del admin. */
export const adminFieldClass =
  "w-full min-w-0 rounded-lg border border-borde bg-fondo px-3 py-2 text-tinta focus:border-titulo focus:outline-none focus-visible:ring-2 focus-visible:ring-titulo/20";

/** Los controles de `ResourceForm`; los formularios escritos a mano usan `adminFieldClass`. */
export const resourceInputClass =
  "admin-input w-full min-w-0 rounded-xl border border-borde bg-fondo px-3 py-2.5 text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titulo aria-[invalid=true]:border-oe-orange disabled:opacity-60";

export function AdminField({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {Children.map(children, (child) => {
        if (
          !help ||
          !isValidElement<{ id?: string; "aria-describedby"?: string }>(child) ||
          child.props.id !== id
        ) {
          return child;
        }
        return cloneElement(child, {
          "aria-describedby": [child.props["aria-describedby"], `${id}-help`]
            .filter(Boolean)
            .join(" "),
        });
      })}
      {help ? (
        <p id={`${id}-help`} className="text-sm text-tinta-suave">
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function AdminCheckbox({
  id,
  name,
  label,
  help,
  defaultChecked = false,
  disabled = false,
}: {
  id: string;
  name: string;
  label: string;
  /** Una ayuda debajo, que la casilla anuncia como su descripción. */
  help?: string;
  defaultChecked?: boolean;
  disabled?: boolean;
}) {
  const box = (
    <label htmlFor={id} className="flex min-h-10 items-start gap-3 text-sm">
      <input
        id={id}
        name={name}
        type="checkbox"
        defaultChecked={defaultChecked}
        disabled={disabled}
        aria-describedby={help ? `${id}-ayuda` : undefined}
        className="mt-0.5 size-5 shrink-0 accent-oe-navy"
      />
      <span>{label}</span>
    </label>
  );
  if (!help) return box;
  return (
    <div className="flex flex-col gap-1">
      {box}
      <p id={`${id}-ayuda`} className="ml-8 text-xs text-tinta-suave">
        {help}
      </p>
    </div>
  );
}

export function AdminBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-borde bg-fondo p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function AdminFact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-tinta-suave">{label}</dt>
      <dd className="break-words text-sm font-medium">{value ?? "—"}</dd>
    </div>
  );
}
