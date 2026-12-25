import type { ClientCopyCode } from "@/shared/copy/client";
import type { SubmitDenial } from "../gamification-types";

/** Las negativas por lo que se escribió: cada formulario trae su texto. */
export type ContentDenial = "INVALID_INPUT" | "INCOMPLETE";

export const SUBMIT_DENIAL_COPY: Record<Exclude<SubmitDenial, ContentDenial>, ClientCopyCode> = {
  DISABLED: "T-2442",
  NOT_FOUND: "T-2441",
  NOT_OPEN: "T-2438",
  NOT_ELIGIBLE: "T-2440",
  ALREADY: "T-2439",
  TERM_CLOSED: "T-2443",
  REQUEST_CONFLICT: "T-2444",
};
