import { AppLink as Link } from "@/shared/ui/AppLink";
import { AdminSectionSelect } from "./AdminSectionSelect";

/** Las secciones de una ficha del admin: pestañas, y en pantallas angostas un selector. */
export function SectionNav({
  label,
  selectLabel = label,
  active,
  options,
}: {
  label: string;
  selectLabel?: string;
  active: string;
  options: Array<{ value: string; label: string; href: string }>;
}) {
  return (
    <nav aria-label={label} className="min-w-0">
      <AdminSectionSelect label={selectLabel} value={active} options={options} />
      <ul className="hidden list-none flex-wrap gap-1 border-b border-borde p-0 md:flex">
        {options.map((option) => (
          <li key={option.value}>
            <Link
              href={option.href}
              aria-current={option.value === active ? "page" : undefined}
              className={`inline-block whitespace-nowrap rounded-t-xl px-3 py-2 text-sm font-semibold ${
                option.value === active
                  ? "bg-accion text-accion-tinta"
                  : "text-titulo hover:bg-relleno"
              }`}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
