"use client";

import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { type CodeLoginState, codeLoginAction } from "../actions";
import { CodeField, EmailField } from "./SignInFields";

interface CodeLoginLabels {
  emailIntro: string;
  deliveryNotice: string;
  emailLabel: string;
  requestButton: string;
  codeTitle: string;
  codeLabel: string;
  rememberLabel: string;
  verifyButton: string;
  restartButton: string;
}

type Props = {
  initialState: CodeLoginState;
  labels: CodeLoginLabels;
};

// Método alterno en dos pasos (ADR-051): correo → código. Los textos llegan del servidor.
export function CodeLoginForm({ initialState, labels }: Props) {
  const [state, action, pending] = useGuardedActionState(
    codeLoginAction,
    initialState,
    ({ previous, payload, message }) =>
      previous.step === "email"
        ? { ...previous, email: formRaw(payload, "email"), fieldError: message }
        : { ...previous, error: message },
  );

  if (state.step === "email") {
    return (
      <ActionForm action={action} className="flex flex-col gap-5" noValidate>
        <p>{labels.emailIntro}</p>
        <p className="sign-in-notice">{labels.deliveryNotice}</p>
        <input type="hidden" name="intent" value="request" />
        <input type="hidden" name="next" value={state.next} />
        <EmailField
          label={labels.emailLabel}
          error={state.fieldError}
          defaultValue={state.email}
          autoComplete="email"
        />
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {labels.requestButton}
        </button>
      </ActionForm>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {state.message ? (
        <output className="block rounded-xl border border-borde bg-fondo-suave px-4 py-3 text-tinta">
          {state.message}
        </output>
      ) : null}
      <ActionForm action={action} className="flex flex-col gap-5" noValidate>
        <input type="hidden" name="intent" value="verify" />
        <input type="hidden" name="next" value={state.next} />
        <input type="hidden" name="email" value={state.email} />
        <h2 className="text-titulo-lg">{labels.codeTitle}</h2>
        <CodeField id="code" errorId="code-error" label={labels.codeLabel} error={state.error} />
        <label className="flex items-center gap-3">
          <input type="checkbox" name="remember" className="size-5 accent-oe-navy" />
          <span>{labels.rememberLabel}</span>
        </label>
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {labels.verifyButton}
        </button>
      </ActionForm>
      <ActionForm action={action}>
        <input type="hidden" name="intent" value="restart" />
        <input type="hidden" name="next" value={state.next} />
        <button type="submit" className="text-enlace underline underline-offset-4">
          {labels.restartButton}
        </button>
      </ActionForm>
    </div>
  );
}
