"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { type CommandActor, requireActorContext } from "@/app/_lib/actor";
import { formBoardDecision } from "@/app/_lib/board-decision";
import { formText } from "@/app/_lib/form";
import { spaceRequest } from "@/app/_lib/space-request";
import {
  addSpaceAs,
  cancelSpaceAs,
  decideSpaceAs,
  requestSpaceAs,
  revokeSpaceAs,
  setSpaceActiveAs,
  withdrawSpaceAs,
} from "@/modules/inventory";
import { reportConflictAs, resolveConflictAs } from "@/modules/participation";
import { t } from "@/shared/copy";

const path = "/app/coordinacion";
async function submit(form: FormData, command: (actor: CommandActor) => Promise<unknown>) {
  const actor = await requireActorContext(path);
  const query = new URLSearchParams();
  const week = z.iso.date().safeParse(formText(form, "fecha"));
  if (week.success) query.set("fecha", week.data);
  let anchor = "";
  try {
    const result = await command(actor);
    if (typeof result === "string") anchor = result;
    query.set("guardado", "1");
  } catch (error) {
    query.set("error", rejectionMessage(error, t("T-260")));
  }
  revalidatePath(path);
  revalidatePath("/admin/mesa");
  revalidatePath("/admin/calendario");
  redirect(`${path}?${query}${anchor && `#${encodeURIComponent(anchor)}`}`);
}
export async function addSpaceAction(form: FormData) {
  return submit(form, (actor) => addSpaceAs(actor, formText(form, "name")));
}
export async function setSpaceAction(form: FormData) {
  return submit(form, (actor) =>
    setSpaceActiveAs(
      actor,
      formText(form, "id"),
      z.enum(["0", "1"]).parse(formText(form, "active")) === "1",
    ),
  );
}
export async function requestSpaceAction(form: FormData) {
  return submit(form, (actor) =>
    requestSpaceAs(
      actor,
      spaceRequest((name) => formText(form, name)),
    ),
  );
}
export async function decideSpaceAction(form: FormData) {
  return submit(form, (actor) =>
    decideSpaceAs(actor, formText(form, "id"), formBoardDecision(form)),
  );
}
export async function withdrawSpaceAction(form: FormData) {
  return submit(form, (actor) => withdrawSpaceAs(actor, formText(form, "id")));
}
export async function cancelSpaceAction(form: FormData) {
  return submit(form, (actor) => cancelSpaceAs(actor, formText(form, "id")));
}
export async function revokeSpaceAction(form: FormData) {
  return submit(form, (actor) =>
    revokeSpaceAs(actor, formText(form, "id"), formText(form, "note")),
  );
}
export async function reportConflictAction(form: FormData) {
  return submit(form, (actor) =>
    reportConflictAs(actor, {
      day: formText(form, "fecha"),
      pairKey: formText(form, "pairKey"),
      attempts: formText(form, "attempts"),
    }),
  );
}
export async function resolveConflictAction(form: FormData) {
  return submit(form, (actor) =>
    resolveConflictAs(actor, formText(form, "id"), formText(form, "resolution")),
  );
}
