import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { t } from "@/shared/copy";
import { ErrorNotice } from "@/shared/ui/Notice";

/** El panel lateral de un registro, con el rechazo de su última action arriba. */
export function RecordPanel({
  title,
  closeHref,
  error,
  children,
}: {
  title: string;
  closeHref: string;
  error: string;
  children: ReactNode;
}) {
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      <ErrorNotice look="box">{error}</ErrorNotice>
      {children}
    </ResourcePanel>
  );
}
