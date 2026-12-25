import { z } from "zod";
import { t } from "@/shared/copy";
import { bogotaInputToUtc } from "./dates";
import { LOCAL_INPUT } from "./dates-pure";

/** Lo que escribe un campo de fecha y hora, en hora de Bogotá; sale como instante. */
export const bogotaDateTime = z
  .string()
  .trim()
  .regex(LOCAL_INPUT, { message: t("T-298") })
  .transform(bogotaInputToUtc);
