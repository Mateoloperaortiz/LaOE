import { optionsOf } from "@/shared/admin-kit/options";
import type { Badge } from "@/shared/admin-kit/types";
import { tLabels } from "@/shared/copy";
import {
  MEMBERSHIP_STATUSES,
  type MembershipStatus,
  membershipStatusLabel,
} from "../domain/access-pure";
import { PERSON_STAGES, type PersonStage } from "../domain/persons";

const stageLabels = tLabels("T-429", PERSON_STAGES);
export const stageOptions = optionsOf(PERSON_STAGES, stageLabels);
export const membershipStatusOptions = MEMBERSHIP_STATUSES.map((value) => ({
  value,
  label: membershipStatusLabel(value),
}));

export function stageLabel(stage: PersonStage): string {
  return stageLabels[stage] ?? stage;
}

const stageBadges: Record<PersonStage, Badge> = {
  PROSPECT: "sky",
  APPLICANT: "sky",
  MEMBER: "amarillo",
  ALUMNI: "paper",
};

const statusBadges: Record<MembershipStatus, Badge> = {
  ACTIVE: "amarillo",
  ON_LEAVE: "sky",
  HONORARY: "azul",
  INACTIVE: "paper",
};

export function stageCell(stage: PersonStage): { text: string; badge: Badge } {
  return { text: stageLabel(stage), badge: stageBadges[stage] };
}

export function membershipStatusCell(status: MembershipStatus): { text: string; badge: Badge } {
  return { text: membershipStatusLabel(status), badge: statusBadges[status] };
}
