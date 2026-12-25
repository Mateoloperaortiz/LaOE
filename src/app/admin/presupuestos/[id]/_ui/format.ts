import { formatDate } from "@/shared/lib/dates";

export function civil(key: string): string {
  return formatDate(new Date(`${key}T12:00:00Z`));
}
