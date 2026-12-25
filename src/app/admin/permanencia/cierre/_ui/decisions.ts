import { tLabels } from "@/shared/copy";

const DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE", "EXIT_OE"] as const;

export function decisionLabel(kind: string): string {
  const labels: Readonly<Record<string, string>> = tLabels("T-802", DECISIONS);
  return labels[kind] ?? kind;
}
