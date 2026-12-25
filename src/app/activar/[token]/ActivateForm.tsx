"use client";

import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { activateAction } from "./actions";
import { initialActivateState } from "./state";

const fieldClass =
  "rounded-xl border-2 border-borde bg-fondo px-4 py-3 text-lg text-tinta focus:border-titulo focus:outline-none";

export function ActivateForm({ token }: { token: string }) {
  const [state, action, pending] = useGuardedActionState(
    activateAction,
    initialActivateState,
    ({ previous, message }) => ({ ...previous, error: message }),
  );

  return (
    <ActionForm action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-2">
        <label htmlFor="password" className="eyebrow">
          {t("T-2103")}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          aria-describedby="password-hint"
          aria-invalid={state.error ? true : undefined}
          className={fieldClass}
        />
        <p id="password-hint" className="text-sm text-tinta-suave">
          {t("T-2105")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="confirmation" className="eyebrow">
          {t("T-2104")}
        </label>
        <input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "activar-error" : undefined}
          className={fieldClass}
        />
      </div>
      {state.error ? (
        <p
          id="activar-error"
          role="alert"
          className="rounded-lg bg-oe-orange px-3 py-2 text-sm font-semibold text-oe-navy"
        >
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
        {t("T-2106")}
      </button>
    </ActionForm>
  );
}
