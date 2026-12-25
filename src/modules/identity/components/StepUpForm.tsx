"use client";

import { ActionForm } from "@/shared/ui/ActionForm";

import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { type StepUpState, stepUpAction } from "../actions";
import { CurrentPassword } from "./CurrentPassword";
import { CodeField } from "./SignInFields";

type Props = {
  initialState: StepUpState;
  labels: {
    intro: string;
    passwordLabel: string;
    visibility: [string, string];
    confirm: string;
    useCode: string;
    codeIntro: string;
    codeLabel: string;
    verify: string;
    usePassword: string;
  };
};

// Step-up (ADR-051): la contraseña del actor antes de una acción sensible; el código al correo
// queda como alternativa para cuando vuelva a llegar.
export function StepUpForm({ initialState, labels }: Props) {
  const [state, action, pending] = useGuardedActionState(
    stepUpAction,
    initialState,
    ({ previous, message }) => ({ ...previous, error: message }),
  );

  if (state.mode === "password") {
    return (
      <div className="flex flex-col gap-6">
        <ActionForm action={action} className="flex flex-col gap-5" noValidate>
          <input type="hidden" name="intent" value="verify-password" />
          <input type="hidden" name="next" value={state.next} />
          <p className="text-lg">{labels.intro}</p>
          <CurrentPassword
            id="stepup-password"
            errorId="stepup-error"
            error={state.error}
            label={labels.passwordLabel}
            visibility={labels.visibility}
          />
          <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
            {labels.confirm}
          </button>
        </ActionForm>
        <ActionForm action={action}>
          <input type="hidden" name="intent" value="use-code" />
          <input type="hidden" name="next" value={state.next} />
          <button type="submit" className="text-enlace text-sm underline underline-offset-4">
            {labels.useCode}
          </button>
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ActionForm action={action} className="flex flex-col gap-5" noValidate>
        <input type="hidden" name="intent" value="verify-code" />
        <input type="hidden" name="next" value={state.next} />
        <p className="text-lg">{labels.codeIntro}</p>
        <CodeField
          id="stepup-code"
          errorId="stepup-error"
          label={labels.codeLabel}
          error={state.error}
        />
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {labels.verify}
        </button>
      </ActionForm>
      <ActionForm action={action}>
        <input type="hidden" name="intent" value="use-password" />
        <input type="hidden" name="next" value={state.next} />
        <button type="submit" className="text-enlace text-sm underline underline-offset-4">
          {labels.usePassword}
        </button>
      </ActionForm>
    </div>
  );
}
