import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function PillLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-full px-3 py-1 text-sm font-semibold ${
        current ? "bg-oe-navy text-oe-paper" : "border border-borde text-titulo"
      }`}
    >
      {children}
    </Link>
  );
}
