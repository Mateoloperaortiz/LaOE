import { type CopyCode, t } from "@/shared/copy";
import type { CodeRejection } from "./domain/otp";
import type { PasswordProblem } from "./domain/pure";

// Lo que se le dice a quien no pudo ingresar o cambiar su contraseña, igual en la web y en la app.

const PASSWORD_PROBLEMS: Record<PasswordProblem, CopyCode> = {
  SHORT: "T-2108",
  COMMON: "T-2110",
  PERSONAL: "T-2110",
};

export const passwordProblemText = (problem: PasswordProblem) => t(PASSWORD_PROBLEMS[problem]);

export function codeDenialText({ reason, attemptsLeft }: CodeRejection): string {
  if (reason === "EXPIRED") return t("T-048");
  if (reason === "LOCKED") return t("T-050");
  return t("T-049", { n: attemptsLeft });
}
