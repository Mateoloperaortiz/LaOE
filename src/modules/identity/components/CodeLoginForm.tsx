"use client";

import { t } from "@/shared/copy/client";
import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { codeLoginAction } from "../actions";
import type { CodeLoginState } from "../sign-in-state";
import { CodeField, EmailField } from "./SignInFields";

// Método alterno en dos pasos (ADR-051): correo → código.
export function CodeLoginForm({ initialState }: { initialState: CodeLoginState }) {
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
        <p>{t("T-041")}</p>
        <p className="sign-in-notice">{t("T-2100")}</p>
        <HiddenFields values={{ intent: "request", next: state.next }} />
        <EmailField error={state.fieldError} defaultValue={state.email} autoComplete="email" />
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {t("T-043")}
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
        <HiddenFields values={{ intent: "verify", next: state.next, email: state.email }} />
        <h2 className="text-titulo-lg">{t("T-045")}</h2>
        <CodeField id="code" errorId="code-error" error={state.error} />
        <label className="flex items-center gap-3">
          <input type="checkbox" name="remember" className="size-5 accent-oe-navy" />
          <span>{t("T-047")}</span>
        </label>
        <button type="submit" disabled={pending} className="boton-calido disabled:opacity-60">
          {t("T-046")}
        </button>
      </ActionForm>
      <ActionForm action={action}>
        <HiddenFields values={{ intent: "restart", next: state.next }} />
        <button type="submit" className="text-enlace underline underline-offset-4">
          {t("T-237")}
        </button>
      </ActionForm>
    </div>
  );
}
