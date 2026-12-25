import type { ReactNode } from "react";

/** Un bloque de un área del comité; `action` va al lado del título. */
export function AreaSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = <h2 className="text-display-md">{title}</h2>;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      {action ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}

/** Lo que tiene título y fecha, uno por fila, o `empty` si no hay. */
export function DatedList({
  empty,
  items,
}: {
  empty: string;
  items: { id: string; title: string; date: string }[];
}) {
  if (items.length === 0) return <p className="text-tinta-suave">{empty}</p>;
  return (
    <ul className="flex list-none flex-col gap-2 p-0">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-borde bg-fondo px-4 py-2"
        >
          <span className="font-semibold">{item.title}</span>
          <span className="text-sm text-tinta-suave">{item.date}</span>
        </li>
      ))}
    </ul>
  );
}
