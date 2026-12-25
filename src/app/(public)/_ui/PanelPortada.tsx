import type { ReactNode } from "react";
import { Imagen, type MediaRef } from "@/modules/content";
import type { ElementoTipo } from "@/shared/brand";
import { t } from "@/shared/copy";
import { PanelGrafico } from "./Afiche";

/** El lado gráfico del afiche de un evento o una edición, con su portada si la tiene. */
export function PanelPortada({
  elemento,
  portada,
  nombre,
  children,
}: {
  elemento: ElementoTipo;
  portada: MediaRef | null;
  nombre: string;
  children?: ReactNode;
}) {
  return (
    <PanelGrafico elemento={elemento}>
      {portada ? (
        <Imagen
          asset={portada}
          alt={t("T-315", { título: nombre })}
          sizes="(min-width: 1024px) 480px, 100vw"
          priority
        />
      ) : null}
      {children}
    </PanelGrafico>
  );
}
