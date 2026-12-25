"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
import {
  createRequestAs,
  REQUEST_KINDS,
  REQUEST_PAYLOAD_SCHEMAS,
  type RequestKind,
  withdrawRequestAs,
} from "@/modules/crm";
import { getMemberActor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { RequestActionState } from "./form-state";

const LOGIN = "/ingresar?next=%2Fapp%2Fsolicitudes";
const idSchema = z.string().regex(/^[a-z0-9-]+$/);

async function requireOwnActor() {
  const actor = await getMemberActor();
  if (!actor) redirect(LOGIN);
  return await actorContext(actor);
}

function isRequestKind(value: string): value is RequestKind {
  return (REQUEST_KINDS as readonly string[]).includes(value);
}

function formIds(formData: FormData, name: string): string[] {
  return formData
    .getAll(name)
    .filter((item): item is string => typeof item === "string" && item !== "");
}

function requestPayload(kind: RequestKind, formData: FormData) {
  const reason = formText(formData, "reason");
  switch (kind) {
    case "LEAVE":
      return { reason, until: formOptional(formData, "until") };
    case "EXCUSE":
      return {
        occasionId: formText(formData, "occasionId"),
        cause: formText(formData, "cause"),
        reason,
        evidence: formOptional(formData, "evidence"),
        lateSubmission: formData.get("lateSubmission") === "on",
      };
    case "RESIGNATION":
      return {
        reason,
        memorialConsent: formData.get("memorialConsent") === "on",
        contactConsent: formData.get("contactConsent") === "on",
        personalEmail: formOptional(formData, "personalEmail"),
      };
    case "TRANSFER":
      return {
        reason,
        leaveCommitteeIds: formIds(formData, "leaveCommitteeIds"),
        joinCommitteeIds: formIds(formData, "joinCommitteeIds"),
      };
  }
}

const FIELD_MESSAGES: Partial<Record<string, "T-1585" | "T-1586" | "T-1587" | "T-2222">> = {
  reason: "T-1585",
  until: "T-1586",
  personalEmail: "T-1587",
  occasionId: "T-2222",
  cause: "T-2222",
};

export async function createRequestAction(
  _previous: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  const actor = await requireOwnActor();
  const kind = formText(formData, "kind");
  if (!isRequestKind(kind)) {
    return { error: t("T-1581") };
  }
  const payload = requestPayload(kind, formData);
  const parsed = REQUEST_PAYLOAD_SCHEMAS[kind].safeParse(payload);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "");
      fieldErrors[field] = t(FIELD_MESSAGES[field] ?? "T-887");
    }
  }
  if (kind === "RESIGNATION" && formData.get("confirm") !== "on") {
    fieldErrors.confirm = t("T-890");
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { error: t("T-1584"), fieldErrors };
  }
  try {
    await createRequestAs(actor, kind, payload);
  } catch (error) {
    if (error instanceof DomainError) {
      if (kind === "EXCUSE" && error.field === "occasionId" && error.message === t("T-2219")) {
        return {
          error: error.message,
          fieldErrors: { lateSubmission: error.message },
          lateOccasionId: formText(formData, "occasionId"),
        };
      }
      return {
        error: error.message,
        ...(error.field ? { fieldErrors: { [error.field]: error.message } } : {}),
      };
    }
    throw error;
  }
  revalidatePath("/app/solicitudes");
  return { success: true };
}

export async function withdrawRequestAction(
  _previous: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  const actor = await requireOwnActor();
  const requestId = idSchema.safeParse(formData.get("requestId"));
  if (!requestId.success) return { error: t("T-032") };
  try {
    await withdrawRequestAs(actor, requestId.data);
  } catch (error) {
    return { error: rejectionMessage(error) };
  }
  revalidatePath("/app/solicitudes");
  return { success: true };
}
