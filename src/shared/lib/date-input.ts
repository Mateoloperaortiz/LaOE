import { z } from "zod";
import { t } from "@/shared/copy";
import { bogotaInputToUtc, LOCAL_INPUT } from "./dates";

/** Lo que escribe un campo de fecha y hora, en hora de Bogotá; sale como instante. */
export const bogotaDateTime = z
  .string()
  .trim()
  .regex(LOCAL_INPUT, { message: t("T-298") })
  .transform(bogotaInputToUtc);
