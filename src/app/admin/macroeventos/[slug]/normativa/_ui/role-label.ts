import type { listMacroeventRoles } from "@/modules/people";

export type Roles = Awaited<ReturnType<typeof listMacroeventRoles>>;

export function roleLabel(roles: Roles, code: string): string {
  return roles.find((role) => role.code === code)?.label ?? code;
}
