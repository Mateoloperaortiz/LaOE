import { z } from "zod";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { BRAND_STATUSES, BRAND_UPDATES } from "../schema";

type Status = (typeof BRAND_STATUSES)[number];
type Kind = (typeof BRAND_UPDATES)[number];
const id = z.string().trim().min(1).max(100);

export const briefSchema = z.object({
  id: z.cuid2(),
  committeeId: id,
  brand: z.string().trim().min(1).max(140),
  title: z.string().trim().min(2).max(240),
  channel: z.string().trim().min(1).max(120),
  contractId: id.optional(),
  agreementRef: z.string().trim().min(1).max(200).optional(),
  signedOn: z.iso.date().optional(),
  freeRein: z.boolean(),
  requirements: z.string().trim().max(3000).default(""),
  marketingId: id,
  liaisonId: id,
  dueOn: z.iso.date(),
});

export function checkBrief(
  input: z.output<typeof briefSchema>,
  signedOn: string | undefined,
  today: string,
) {
  if (!signedOn || Boolean(input.contractId) === Boolean(input.agreementRef)) {
    throw new DomainError(t("T-5574"));
  }
  if (signedOn > today || signedOn > input.dueOn) throw new DomainError(t("T-5575"));
  if (input.freeRein === Boolean(input.requirements)) throw new DomainError(t("T-5577"));
  return signedOn;
}

export const progressSchema = z.object({
  id,
  revision: z.coerce.number().int().nonnegative(),
  kind: z.enum(["NOTE", "START", "DELIVER", "CONFIRM", "REQUEST_CHANGES"]),
  body: z.string().trim().max(2000).default(""),
  evidenceUrl: z.string().trim().max(2048).optional(),
  creativeId: id.optional(),
});

export function checkProgress(input: z.output<typeof progressSchema>) {
  const { kind, body, evidenceUrl, creativeId } = input;
  if ((kind === "REQUEST_CHANGES" || kind === "NOTE") && !body) throw new DomainError(t("T-5580"));
  if ((kind === "DELIVER") !== Boolean(evidenceUrl || creativeId))
    throw new DomainError(t("T-5578"));
  if (evidenceUrl !== undefined) {
    const url = URL.parse(evidenceUrl);
    if (
      !url ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !/^https:\/\//i.test(evidenceUrl)
    ) {
      throw new DomainError(t("T-5578"));
    }
  }
}

/** Lo que puede registrar una persona según el estado y sus cargos en el comité de la marca. */
export function allowedBrandUpdates(
  status: Status,
  roles: { marketing: boolean; liaison: boolean } | undefined,
) {
  const actions: Partial<Record<Kind, Status>> = { NOTE: status };
  if (roles?.marketing && status === "PENDING") actions.START = "IN_PROGRESS";
  if (roles?.marketing && status === "IN_PROGRESS") actions.DELIVER = "DELIVERED";
  if (roles?.liaison && status === "DELIVERED") {
    actions.CONFIRM = "CONFIRMED";
    actions.REQUEST_CHANGES = "IN_PROGRESS";
  }
  return actions;
}
