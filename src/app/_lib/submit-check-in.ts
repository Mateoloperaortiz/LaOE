import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import { checkInSelfAs, type SelfCheckInResult } from "@/modules/participation";
import { isPublicId } from "@/shared/lib/occasion-public-id";

const inputSchema = z.object({
  publicId: z.string().trim().refine(isPublicId),
  code: z
    .string()
    .trim()
    .max(12)
    .optional()
    .transform((value) => value || null),
  boosterId: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => value || null),
});

export const CHECK_IN_RESULTS = [
  "puntos",
  "registrado",
  "pendiente",
  "repetido",
  "codigo",
  "falta-codigo",
  "cerrado",
  "no-abre",
  "nuevos",
  "inactivo",
  "sin-semestre",
  "no-existe",
  "booster",
] as const;
export type CheckInResultCode = (typeof CHECK_IN_RESULTS)[number];

function codeFor(result: SelfCheckInResult): CheckInResultCode {
  if (result.ok) {
    if (result.outcome === "APPROVED_WITH_POINTS") return "puntos";
    return result.outcome === "PENDING" ? "pendiente" : "registrado";
  }
  switch (result.reason) {
    case "ALREADY":
      return "repetido";
    case "BAD_CODE":
      return "codigo";
    case "CODE_REQUIRED":
      return "falta-codigo";
    case "NOT_OPEN_YET":
      return "no-abre";
    case "NEW_MEMBERS_ONLY":
      return "nuevos";
    case "NOT_ELIGIBLE":
      return "inactivo";
    case "TERM_CLOSED":
      return "sin-semestre";
    case "NOT_FOUND":
      return "no-existe";
    case "BOOSTER":
      return "booster";
    default:
      return "cerrado";
  }
}

export async function submitCheckIn(
  actor: Actor,
  values: { publicId: string; code?: string | undefined; boosterId?: string | undefined },
): Promise<string | null> {
  const parsed = inputSchema.safeParse(values);
  if (!parsed.success) return null;
  const { publicId, code, boosterId } = parsed.data;
  const result = await checkInSelfAs(await actorContext(actor), { publicId, code, boosterId });
  const params = new URLSearchParams({ r: codeFor(result) });
  if (code && !result.ok && result.reason === "BAD_CODE") {
    params.set("c", code);
  }
  if (!result.ok && result.reason === "BOOSTER" && result.message) {
    params.set("m", result.message.slice(0, 200));
  }
  if (result.ok && boosterId) {
    params.set("b", boosterId);
  }
  return `/a/${publicId}?${params.toString()}`;
}
