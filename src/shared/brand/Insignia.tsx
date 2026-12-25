import type { ReactNode } from "react";

type Background =
  | "amarillo"
  | "naranja"
  | "azul"
  | "sky"
  | "navy"
  | "paper"
  | "cream"
  | "yellow-soft";

type Props = {
  background?: Background;
  className?: string;
  children: ReactNode;
};

// Combinaciones permitidas por el manual: texto navy sobre los cálidos y claros; paper sobre navy.
const backgroundClasses: Record<Background, string> = {
  amarillo: "bg-oe-yellow text-oe-navy",
  naranja: "bg-oe-orange text-oe-navy",
  azul: "bg-oe-blue text-oe-navy",
  sky: "bg-oe-sky text-oe-navy",
  navy: "bg-oe-navy text-oe-paper",
  paper: "bg-oe-paper text-oe-navy border border-oe-blue-soft",
  cream: "bg-oe-cream text-oe-navy border border-oe-blue-soft",
  "yellow-soft": "bg-oe-yellow-soft text-oe-navy",
};

export function Insignia({ background = "sky", className = "", children }: Props) {
  return (
    <span
      className={`eyebrow inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs ${backgroundClasses[background]} ${className}`}
    >
      {children}
    </span>
  );
}
