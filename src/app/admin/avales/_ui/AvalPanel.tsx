import type { ReactNode } from "react";
import { tLabels, tList } from "@/shared/copy";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { AVAL_KINDS, type AvalKind } from "./kinds";

/** La ficha de un aval. Como diálogo deja inerte lo de atrás, así que el aviso va adentro. */
export function AvalPanel({
  kind,
  title,
  notice,
  children,
}: {
  kind: AvalKind;
  title: string;
  notice: ReactNode;
  children: ReactNode;
}) {
  return (
    <DetailPanel
      title={title}
      eyebrow={tLabels("T-5084", AVAL_KINDS)[kind]}
      closeHref="/admin/avales"
      closeLabel={tList("T-5086")[7]}
    >
      {notice}
      {children}
    </DetailPanel>
  );
}
