"use client";

import { useId } from "react";
import type { FormField } from "@/modules/forms";
import { answersFromFormData } from "@/modules/forms/components/answers";
import { FormFields } from "@/modules/forms/components/FormFields";
import { t, tList } from "@/shared/copy/client";
import { formRaw } from "@/shared/lib/form-data";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { submitAction } from "./actions";
import { initialSubmitState, type SubmitState } from "./state";

// Formulario propio en el navegador: controles nativos, errores por campo y campo trampa oculto.

interface FormularioPublicoProps {
  slug: string;
  fields: FormField[];
  isPublic: boolean;
  consentRequired: boolean;
  honeypotName: string;
  memberLine: string | null;
}

const inputClass =
  "w-full rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-base text-tinta focus:border-titulo focus:outline-none";

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <span id={id} role="alert" className="text-sm font-semibold text-oe-orange">
      {message}
    </span>
  ) : null;
}

function IdentityFields({ state, baseId }: { state: SubmitState; baseId: string }) {
  const [firstName, lastName, email] = tList("T-851");
  const value = (key: string) => {
    const raw = state.values[key];
    return typeof raw === "string" ? raw : "";
  };
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {(
        [
          ["firstName", firstName, "given-name", "text"],
          ["lastName", lastName, "family-name", "text"],
          ["email", email, "email", "email"],
        ] as const
      ).map(([name, label, autoComplete, type]) => {
        const id = `${baseId}-${name}`;
        const error = state.errors[name];
        return (
          <div
            key={name}
            className={
              name === "email" ? "flex flex-col gap-1 sm:col-span-2" : "flex flex-col gap-1"
            }
          >
            <label htmlFor={id} className="font-semibold">
              {label}
              <span aria-hidden="true"> *</span>
            </label>
            <input
              id={id}
              name={name}
              type={type}
              autoComplete={autoComplete}
              defaultValue={value(name)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className={inputClass}
            />
            <FieldError id={`${id}-error`} message={error} />
          </div>
        );
      })}
    </div>
  );
}

export function FormularioPublico(props: FormularioPublicoProps) {
  const [state, action, pending] = useGuardedActionState<SubmitState, FormData>(
    submitAction,
    initialSubmitState,
    ({ payload, message }) => ({
      errors: {},
      message,
      values: {
        firstName: formRaw(payload, "firstName"),
        lastName: formRaw(payload, "lastName"),
        email: formRaw(payload, "email"),
        ...answersFromFormData(payload, props.fields),
      },
    }),
  );
  const baseId = useId();
  return (
    <ActionForm action={action} className="flex max-w-2xl flex-col gap-6" noValidate>
      <input type="hidden" name="slug" value={props.slug} />
      {state.message ? (
        <p
          role="alert"
          className="rounded-xl bg-oe-orange px-4 py-3 text-base font-semibold text-oe-navy"
        >
          {state.message}
        </p>
      ) : null}
      <p className="text-sm text-tinta-suave">{t("T-866")}</p>
      {props.isPublic ? (
        <IdentityFields state={state} baseId={baseId} />
      ) : props.memberLine ? (
        <p className="text-base">{props.memberLine}</p>
      ) : null}
      {/* React reinicia el formulario al terminar la acción: la clave remonta los campos con lo escrito
          como valor por defecto (un <select> no vuelve a su opción si solo cambia defaultValue). */}
      <FormFields
        key={JSON.stringify(state.values)}
        fields={props.fields}
        values={state.values}
        errors={state.errors}
        labels={{ required: t("T-853"), multiHelp: t("T-870"), dateHelp: t("T-871") }}
        inputClass={inputClass}
      />
      {/* Campo trampa: fuera de la vista y del orden de tabulación; un humano no lo llena. */}
      <div
        className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden"
        aria-hidden="true"
      >
        <label htmlFor={`${baseId}-hp`}>{t("T-873")}</label>
        <input
          id={`${baseId}-hp`}
          name={props.honeypotName}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      {props.isPublic && props.consentRequired ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${baseId}-consent`} className="flex items-start gap-3">
            <input
              id={`${baseId}-consent`}
              name="consent"
              type="checkbox"
              className="mt-1 size-5"
              aria-invalid={state.errors.consent ? true : undefined}
              aria-describedby={state.errors.consent ? `${baseId}-consent-error` : undefined}
            />
            <span>
              {t("T-154")}{" "}
              <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="underline">
                {t("T-865")}
              </a>
            </span>
          </label>
          <FieldError id={`${baseId}-consent-error`} message={state.errors.consent} />
        </div>
      ) : null}
      <button type="submit" className="boton-calido self-start" disabled={pending}>
        {t("T-852")}
      </button>
    </ActionForm>
  );
}
