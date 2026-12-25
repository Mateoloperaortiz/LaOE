import type { Metadata } from "next";
import "./presentation.css";

// Las pantallas para el proyector, en otra ventana (ADR-181). Van sin el marco de la Operación ni
// de Mi OE, y cada una exige el permiso de su pantalla de siempre.

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PresentationLayout({ children }: LayoutProps<"/presentar">) {
  return (
    <main className="presentacion" data-capa="marca">
      {children}
    </main>
  );
}
