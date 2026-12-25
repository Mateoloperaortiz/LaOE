import { optionsOf } from "@/shared/admin-kit/options";
import type { Badge } from "@/shared/admin-kit/types";
import { tLabels } from "@/shared/copy";

const STAGE_CODES = ["PROSPECT", "APPLICANT", "MEMBER", "ALUMNI"] as const;
export const STATUS_CODES = ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const;
const stageLabels: Readonly<Record<string, string>> = tLabels("T-429", STAGE_CODES);
const statusLabels: Readonly<Record<string, string>> = tLabels("T-381", STATUS_CODES);
export const stageOptions = optionsOf<string>(STAGE_CODES, stageLabels);
export const personStatusOptions = optionsOf<string>(STATUS_CODES, statusLabels);

export function stageLabel(stage: string): string {
  return stageLabels[stage] ?? stage;
}

export function statusLabel(status: string): string {
  return statusLabels[status] ?? status;
}

const stageBadges: Record<(typeof STAGE_CODES)[number], Badge> = {
  PROSPECT: "sky",
  APPLICANT: "sky",
  MEMBER: "amarillo",
  ALUMNI: "paper",
};

const statusBadges: Record<(typeof STATUS_CODES)[number], Badge> = {
  ACTIVE: "amarillo",
  ON_LEAVE: "sky",
  HONORARY: "azul",
  INACTIVE: "paper",
};

export function stageCell(stage: (typeof STAGE_CODES)[number]): { text: string; badge: Badge } {
  return { text: stageLabel(stage), badge: stageBadges[stage] };
}

export function statusCell(status: (typeof STATUS_CODES)[number]): { text: string; badge: Badge } {
  return { text: statusLabel(status), badge: statusBadges[status] };
}
