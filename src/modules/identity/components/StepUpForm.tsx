"use client";

import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { stepUpAction } from "../actions";
import type { StepUpState } from "../sign-in-state";
import { CurrentPassword } from "./CurrentPassword";
import { CodeField } from "./SignInFields";

// Step-up (ADR-051): la contraseña del actor antes de una acción sensible; el código al correo
// queda como alternativa para cuando vuelva a llegar.
export function StepUpForm({ initialState }: { initialState: StepUpState }) {
  const [state, action, pending] = useGuardedActionState(
    stepUpAction,
    initialState,
    ({ previous, message }) => ({ ...previous, error: message }),
  );

  const byPassword = state.mode === "password";
  return (
    <div className="flex flex-col gap-6">
      <ActionForm action={action} className="flex flex-col gap-5" noValidate>
        <HiddenFields
          values={{ intent: byPassword ? "verify-password" : "verify-code", next: state.next }}
        />
        <p className="text-lg">{t(byPassword ? "T-2117" : "T-055")}</p>
        {byPassword ? (
          <CurrentPassword id="stepup-password" errorId="stepup-error" error={state.error} />
        ) : (
          <CodeField id="stepup-code" errorId="stepup-error" error={state.error} />
        )}
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {t(byPassword ? "T-2095" : "T-046")}
        </button>
      </ActionForm>
      <ActionForm action={action}>
        <HiddenFields
          values={{ intent: byPassword ? "use-code" : "use-password", next: state.next }}
        />
        <button type="submit" className="text-enlace text-sm underline underline-offset-4">
          {t(byPassword ? "T-2099" : "T-2133")}
        </button>
      </ActionForm>
    </div>
  );
}
