import { type ActorPermission, PERMISSION_CODES } from "@/modules/identity";
import { type CurrentCommittees, type Person360, partitionRoleHistory } from "@/modules/people";
import { tLabels } from "@/shared/copy";
import type { Tab } from "./person-tabs";

export type Person = Person360["person"];

/** Los puestos del formulario de comités; la action lee los mismos. */
export const MAX_COMMITTEES = 3;

/** Una pestaña de la ficha, con el panel (`accion`) y los avisos que lleve la URL. */
export function personHref(id: string, tab: Tab, extra: Record<string, string> = {}): string {
  return `/admin/personas/${id}?${new URLSearchParams({ pestana: tab, ...extra })}`;
}

/** La membresía que no está inactiva: en licencia y honoraria también cuentan. */
export function liveMembership({ membership }: Person360): Person360["membership"] {
  return membership?.status === "INACTIVE" ? null : membership;
}

/** Los cargos de ahora, los pasados y los que vienen. */
export function roleHistoryOf(data: Person360, { term }: CurrentCommittees) {
  return partitionRoleHistory(data.roleHistory, term, liveMembership(data) !== null);
}

export function fullName(person: Person): string {
  return person.fullName?.trim() ?? "";
}

/** El permiso como lo lee GH; el del líder técnico dice de qué comité. */
export function permissionLabel(
  permission: ActorPermission,
  committeeNames: Map<string, string>,
): string {
  const label = tLabels("T-289", PERMISSION_CODES)[permission.code];
  return permission.code === "COMMITTEE_LEADER"
    ? `${label} · ${committeeNames.get(permission.committeeId ?? "") ?? ""}`
    : label;
}
