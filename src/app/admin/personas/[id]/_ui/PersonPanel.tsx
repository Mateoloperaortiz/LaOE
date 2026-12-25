import { PanelForm, type PanelFormProps } from "@/app/admin/_kit/PanelForm";
import { ErrorNotice } from "@/shared/ui/Notice";

export type PanelFrame = { personId: string; closeHref: string; error: string };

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
