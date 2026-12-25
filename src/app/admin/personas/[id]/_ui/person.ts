import type { Person360 } from "@/modules/people";
import type { Tab } from "./etiquetas";

/** Una pestaña de la ficha, con el panel (`accion`) y los avisos que lleve la URL. */
export function personHref(id: string, tab: Tab, extra: Record<string, string> = {}): string {
  return `/admin/personas/${id}?${new URLSearchParams({ pestana: tab, ...extra })}`;
}

/** La membresía que no está inactiva: en licencia y honoraria también cuentan. */
export function liveMembership({ membership }: Person360): Person360["membership"] {
  return membership?.status === "INACTIVE" ? null : membership;
}

export function fullName(person: Person360["person"]): string {
  return person.fullName?.trim() ?? "";
}
