import type { ReactNode } from "react";

export function PageHeader({
  title,
  intro,
  children,
}: {
  title: ReactNode;
  intro: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="titulo-pantalla">{title}</h1>
      <p className="text-secundario text-tinta-secundaria">{intro}</p>
      {children}
    </header>
  );
}
