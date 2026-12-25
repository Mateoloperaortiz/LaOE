import { PanelForm, type PanelFormProps } from "@/app/admin/_kit/PanelForm";
import { ErrorNotice } from "@/shared/ui/Notice";

/** Lo que llevan todos los paneles: de quién es la ficha, a dónde se vuelve y el error de la action. */
export type PanelFrame = { personId: string; closeHref: string; error: string };

/** Un panel lateral de la Persona 360. */
export function PersonPanel({
  frame,
  intro,
  ...panel
}: Omit<PanelFormProps, "closeHref" | "hidden" | "stickyButtons"> & { frame: PanelFrame }) {
  return (
    <PanelForm
      {...panel}
      closeHref={frame.closeHref}
      hidden={{ personId: frame.personId }}
      stickyButtons
      intro={
        <>
          <ErrorNotice look="box">{frame.error}</ErrorNotice>
          {intro}
        </>
      }
    />
  );
}
