import type { RequestKind } from "@/modules/crm";

export interface RequestActionState {
  error?: string;
  fieldErrors?: Record<string, string>;
  lateOccasionId?: string;
  success?: boolean;
}

export interface CommitteeOption {
  id: string;
  name: string;
}

export interface OccasionOption {
  deadline: string;
  optionLabel: string;
  late: boolean;
  id: string;
  label: string;
}

export interface CauseOption {
  code: string;
  label: string;
}

export const requestTypes: Record<string, RequestKind> = {
  licencia: "LEAVE",
  cambio: "TRANSFER",
  retiro: "RESIGNATION",
  excusa: "EXCUSE",
};
