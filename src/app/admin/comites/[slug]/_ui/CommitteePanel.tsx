import { PanelForm, type PanelFormProps } from "@/app/admin/_kit/PanelForm";
import type { CommitteeArea } from "@/modules/people";
import { ErrorNotice } from "@/shared/ui/Notice";
import { areaHref } from "./href";

export type PanelFrame = { slug: string; area: CommitteeArea; error: string };

export function CommitteePanel({
  frame: { slug, area, error },
  personId,
  children,
  ...panel
}: Pick<PanelFormProps, "title" | "action" | "submit" | "children"> & {
  frame: PanelFrame;
  personId?: string;
}) {
  return (
    <PanelForm
      {...panel}
      closeHref={areaHref(slug, area)}
      hidden={personId ? { slug, personId } : { slug }}
    >
      <ErrorNotice>{error}</ErrorNotice>
      {children}
    </PanelForm>
  );
}
