import type { ReactNode } from "react";

// Ficha de estado de la capa funcional (ADR-158, ADR-163). Su texto ya dice el estado, así que el
// color solo acompaña.

type Tone = "neutral" | "error" | "success" | "warning" | "info";

const TONE: Record<Tone, string> = {
  neutral: "bg-relleno text-tinta",
  error: "bg-error-fondo text-error",
  success: "bg-exito-fondo text-exito",
  warning: "bg-aviso-fondo text-estado-tinta",
  info: "bg-info-fondo text-estado-tinta",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-etiqueta font-semibold ${TONE[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
