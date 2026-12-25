import type { AvailabilityGroup } from "@/modules/availability";

export type GroupRef = Pick<AvailabilityGroup, "type" | "id">;

export const groupParam = ({ type, id }: GroupRef): string => `${type}:${id}`;

/** `COMMITTEE:id` o `WORK_GROUP:id`; cualquier otra cosa no nombra un grupo. */
export function parseGroup(raw: string): GroupRef | null {
  const [type, id, extra] = raw.split(":");
  if (type !== "COMMITTEE" && type !== "WORK_GROUP") return null;
  return id && id.length <= 100 && extra === undefined ? { type, id } : null;
}
