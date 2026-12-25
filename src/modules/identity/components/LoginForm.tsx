"use client";

import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { type LoginState, loginAction } from "../actions";
import { CurrentPassword } from "./CurrentPassword";
import { EmailField } from "./SignInFields";

interface LoginLabels {
  emailLabel: string;
  passwordLabel: string;
  visibility: [string, string];
  rememberLabel: string;
  submitButton: string;
}

type Props = {
  initialState: LoginState;
  labels: LoginLabels;
};

// Ingreso con la contraseña propia (ADR-051). Un solo paso; los textos llegan del servidor.
export function LoginForm({ initialState, labels }: Props) {
  const [state, action, pending] = useGuardedActionState(
    loginAction,
    initialState,
    ({ previous, payload, message }) => ({
      ...previous,
      email: formRaw(payload, "email"),
      error: message,
      fieldError: null,
    }),
  );

  return (
    <ActionForm action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={state.next} />
      <EmailField
        label={labels.emailLabel}
        error={state.fieldError}
        defaultValue={state.email}
        autoComplete="username"
      />
      <CurrentPassword
        id="password"
        errorId="password-error"
        error={state.error}
        label={labels.passwordLabel}
        visibility={labels.visibility}
      />
      <label className="flex items-center gap-3">
        <input type="checkbox" name="remember" className="size-5 accent-oe-navy" />
        <span>{labels.rememberLabel}</span>
      </label>
      <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
        {labels.submitButton}
      </button>
    </ActionForm>
  );
}
