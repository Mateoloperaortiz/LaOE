import { PanelForm, type PanelFormProps } from "@/app/admin/_kit/PanelForm";
import type { CommitteeArea } from "@/modules/people";
import { ErrorNotice } from "@/shared/ui/Notice";
import { areaHref } from "./href";

/** De qué comité y área es un panel, y el error con el que volvió la action. */
export type PanelFrame = { slug: string; area: CommitteeArea; error: string };

/** Un panel lateral de la vista del comité. */
export function CommitteePanel({
  frame: { slug, area, error },
  personId,
  children,
  ...panel
}: Pick<PanelFormProps, "title" | "action" | "submit" | "children"> & {
  frame: PanelFrame;
  /** El miembro sobre el que actúa, si es uno. */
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
