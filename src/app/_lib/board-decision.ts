import { z } from "zod";
import { BOARD_DECISIONS, type BoardDecision } from "@/modules/people";
import { formText } from "./form";

/** Lo que decide un cargo de la junta sobre un aval, con su nota. */
export function formBoardDecision(formData: FormData): BoardDecision {
  return {
    decision: z.enum(BOARD_DECISIONS).parse(formText(formData, "decision")),
    note: formText(formData, "note"),
  };
}
