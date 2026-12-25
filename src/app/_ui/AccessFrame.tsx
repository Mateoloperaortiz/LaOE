import type { ReactNode } from "react";
import "../app/member.css";

// El marco de las pantallas de acceso (ADR-188): ingreso, activación, autorización, baja de campañas
// y check-in por QR. Son pantallas de trabajo, así que comparten la hoja de estilos de Mi OE.
export function AccessFrame({ children }: { children: ReactNode }) {
  return (
    <div className="acceso-shell fondo-sobrio" data-capa="funcional">
      {children}
    </div>
  );
}
