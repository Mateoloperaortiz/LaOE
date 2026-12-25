import { tLabels } from "@/shared/copy";

const DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE", "EXIT_OE"] as const;

export type Decision = (typeof DECISIONS)[number];

export function decisionLabel(decision: Decision): string {
  return tLabels("T-802", DECISIONS)[decision] ?? decision;
}
