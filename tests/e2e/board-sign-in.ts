import type { Browser } from "@playwright/test";
import type { prepareBoardScenarios } from "../review/board-scenarios";
import { signInAs } from "./sessions";

type Scenarios = Awaited<ReturnType<typeof prepareBoardScenarios>>;

export async function signIn(
  browser: Browser,
  scenarios: Scenarios,
  role: Scenarios["accounts"][number]["key"],
  destination: string,
) {
  const account = scenarios.accounts.find((row) => row.key === role);
  if (!account) throw new Error(`Falta la cuenta de ensayo ${role}`);
  return signInAs(browser, account, destination);
}
