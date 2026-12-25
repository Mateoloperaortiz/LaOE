import type { ReactNode } from "react";
import { tLabels, tList } from "@/shared/copy";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { APPROVAL_KINDS, type ApprovalKind } from "../../_kit/approval-kinds";

/** La ficha de un aval. Como diálogo deja inerte lo de atrás, así que el aviso va adentro. */
export function ApprovalPanel({
  kind,
  title,
  notice,
  children,
}: {
  kind: ApprovalKind;
  title: string;
  notice: ReactNode;
  children: ReactNode;
}) {
  return (
    <DetailPanel
      title={title}
      eyebrow={tLabels("T-5084", APPROVAL_KINDS)[kind]}
      closeHref="/admin/avales"
      closeLabel={tList("T-5086")[7]}
    >
      {notice}
      {children}
    </DetailPanel>
  );
}
