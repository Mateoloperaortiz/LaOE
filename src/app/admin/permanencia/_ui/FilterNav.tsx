import { AppLink as Link } from "@/shared/ui/AppLink";

export function FilterNav<Key extends string>({
  label,
  options,
  current,
}: {
  label: string;
  options: Array<{ key: Key; label: string; href: string }>;
  current: Key;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Link
          key={option.key}
          href={option.href}
          aria-current={option.key === current ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm font-semibold no-underline ${option.key === current ? "bg-oe-navy text-oe-paper" : "bg-fondo-suave text-titulo"}`}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
