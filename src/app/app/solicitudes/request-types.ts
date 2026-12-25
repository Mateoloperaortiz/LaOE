import type { RequestOptions } from "@/app/_reads/request-options";

export interface RequestActionState {
  error?: string;
  fieldErrors?: Record<string, string>;
  lateOccasionId?: string;
  success?: boolean;
}

export type CommitteeOption = RequestOptions["committees"]["current"][number];
export type OccasionOption = RequestOptions["occasionOptions"][number];
export type CauseOption = RequestOptions["causeOptions"][number];
