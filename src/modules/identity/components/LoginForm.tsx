"use client";

import { t } from "@/shared/copy/client";
import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { loginAction } from "../actions";
import type { LoginState } from "../sign-in-state";
import { CurrentPassword } from "./CurrentPassword";
import { EmailField } from "./SignInFields";

// Ingreso con la contraseña propia (ADR-051).
export function LoginForm({ initialState }: { initialState: LoginState }) {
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
      <EmailField error={state.fieldError} defaultValue={state.email} autoComplete="username" />
      <CurrentPassword id="password" errorId="password-error" error={state.error} />
      <label className="flex items-center gap-3">
        <input type="checkbox" name="remember" className="size-5 accent-oe-navy" />
        <span>{t("T-047")}</span>
      </label>
      <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
        {t("T-2095")}
      </button>
    </ActionForm>
  );
}
