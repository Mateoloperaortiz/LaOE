"use client";

import type { FormField } from "@/modules/forms";
import { answersFromFormData } from "@/modules/forms/components/answers";
import { FormFields } from "@/modules/forms/components/FormFields";
import { t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { answerSurveyAction } from "./actions";
import { initialSurveyState, type SurveyFormState } from "./state";

// La encuesta en el navegador (ADR-038): controles nativos y errores por campo. Al terminar muestra
// el gracias; si la invitación cambió de estado, lo dice.

interface FormularioEncuestaProps {
  /** El token del enlace, o el id de la invitación cuando se abre con la sesión (ADR-174). */
  token?: string;
  invite?: string;
  fields: FormField[];
  /** Lo que dice una invitación que cambió de estado con el formulario abierto. */
  closed: Record<Exclude<SurveyFormState["state"], "OPEN">, string>;
}

const inputClass =
  "w-full rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-base text-tinta focus:border-titulo focus:outline-none";

export function FormularioEncuesta(props: FormularioEncuestaProps) {
  const [state, action, pending] = useGuardedActionState<SurveyFormState, FormData>(
    answerSurveyAction,
    initialSurveyState,
    ({ previous, payload, message }) => ({
      ...previous,
      errors: {},
      values: answersFromFormData(payload, props.fields),
      message,
    }),
  );
  if (state.done) {
    return (
      <output className="block rounded-xl bg-oe-yellow-soft px-4 py-3 text-lg font-semibold text-oe-navy">
        {t("T-1098")}
      </output>
    );
  }
  if (state.state !== "OPEN") {
    return (
      <p role="alert" className="rounded-xl bg-oe-orange px-4 py-3 font-semibold text-oe-navy">
        {props.closed[state.state]}
      </p>
    );
  }
  return (
    <ActionForm action={action} className="flex max-w-2xl flex-col gap-6" noValidate>
      {props.invite ? (
        <input type="hidden" name="invite" value={props.invite} />
      ) : (
        <input type="hidden" name="token" value={props.token ?? ""} />
      )}
      {state.message ? (
        <p role="alert" className="rounded-xl bg-oe-orange px-4 py-3 font-semibold text-oe-navy">
          {state.message}
        </p>
      ) : null}
      <FormFields
        key={JSON.stringify(state.values)}
        fields={props.fields}
        values={state.values}
        errors={state.errors}
        labels={{
          required: t("T-853"),
          multiHelp: t("T-870"),
          dateHelp: t("T-871"),
          rating: tList("T-1102"),
        }}
        inputClass={inputClass}
      />
      <button type="submit" className="boton-calido self-start" disabled={pending}>
        {t("T-1097")}
      </button>
    </ActionForm>
  );
}
