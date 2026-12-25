import type { ReactNode } from "react";
import { MediaImage, type MediaRef } from "@/modules/content";
import type { ElementoKind } from "@/shared/brand";
import { t } from "@/shared/copy";
import { GraphicPanel } from "./Afiche";

/** El lado gráfico del afiche de un evento o una edición, con su portada si la tiene. */
export function CoverPanel({
  element,
  cover,
  name,
  children,
}: {
  element: ElementoKind;
  cover: MediaRef | null;
  name: string;
  children?: ReactNode;
}) {
  return (
    <GraphicPanel element={element}>
      {cover ? (
        <MediaImage
          asset={cover}
          alt={t("T-315", { título: name })}
          sizes="(min-width: 1024px) 480px, 100vw"
          priority
        />
      ) : null}
      {children}
    </GraphicPanel>
  );
}
