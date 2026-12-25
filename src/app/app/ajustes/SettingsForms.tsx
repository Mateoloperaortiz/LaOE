"use client";

import {
  type InputHTMLAttributes,
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import {
  type ContactState,
  type PreferencesState,
  updateContactAction,
  updatePreferencesAction,
} from "./actions";

// React 19 reinicia el formulario después de resolver la acción. Estos formularios son
// controlados: se conserva su estado también para casillas cuyo defaultChecked quedó inicial.
const inputClass = "w-full rounded-xl border border-borde bg-fondo px-3 py-2 text-tinta";

type FormState = { status: "idle" | "done" | "error"; message?: string };

/** Guarda sin dobles envíos y, si algo falla, lleva el foco al campo con error o al aviso. */
function useSettingsForm<State extends FormState>(
  save: (previous: State, data: FormData) => Promise<State>,
  initial: State,
) {
  const ref = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const [state, action, pending] = useGuardedActionState(
    async (previous: State, data: FormData) => {
      try {
        return await save(previous, data);
      } finally {
        busy.current = false;
      }
    },
    initial,
    () => ({ ...initial, status: "error", message: t("T-1629") }),
  );
  useEffect(() => {
    if (state.status === "error") {
      ref.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
    }
  }, [state]);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (busy.current) event.preventDefault();
    else busy.current = true;
  };
  return { state, pending, form: { ref, action, onSubmit } };
}

function SettingsForm({
  state,
  pending,
  form,
  submit,
  done,
  children,
}: {
  state: FormState;
  pending: boolean;
  form: ReturnType<typeof useSettingsForm>["form"];
  submit: string;
  done: string;
  children: ReactNode;
}) {
  return (
    <ActionForm
      {...form}
      onReset={(event) => event.preventDefault()}
      className="flex max-w-xl flex-col gap-4"
    >
      <fieldset disabled={pending} aria-busy={pending} className="flex min-w-0 flex-col gap-4">
        {children}
        <button type="submit" className="boton-primario self-start">
          {pending ? t("T-1628") : submit}
        </button>
      </fieldset>
      {state.status === "error" ? (
        <p role="alert" tabIndex={-1} className="rounded-lg border border-oe-orange p-3 text-sm">
          {state.message}
        </p>
      ) : null}
      {state.status === "done" ? (
        <output className="text-sm font-semibold" aria-live="polite">
          {done}
        </output>
      ) : null}
    </ActionForm>
  );
}

function ContactField({
  id,
  slug,
  label,
  help,
  error,
  onValue,
  ...input
}: {
  id: string;
  /** Prefijo de los ids de la ayuda y del error. */
  slug: string;
  label: string;
  help?: string;
  error: string | undefined;
  onValue: (value: string) => void;
} & InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [help && `${slug}-help`, error && `${slug}-error`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        {...input}
        onChange={(event) => onValue(event.target.value)}
        className={inputClass}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy || undefined}
      />
      {help ? (
        <p id={`${slug}-help`} className="text-sm text-tinta-suave">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${slug}-error`} className="text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ContactForm({
  email,
  phone,
  personalEmail,
  cardUid,
}: {
  email: string;
  phone: string;
  personalEmail: string;
  cardUid: string;
}) {
  const [values, setValues] = useState({ phone, personalEmail, cardUid });
  const settings = useSettingsForm<ContactState>(updateContactAction, {
    status: "idle",
    errors: {},
  });
  const { state } = settings;
  useEffect(() => {
    if (state.status === "done" && state.values) setValues(state.values);
  }, [state]);

  return (
    <SettingsForm {...settings} submit={t("T-253")} done={t("T-259")}>
      <legend className="mb-3 font-bold">{t("T-1630")}</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor="email">{t("T-406")}</label>
        <input id="email" type="email" value={email} readOnly className={inputClass} />
      </div>
      <ContactField
        id="phone"
        slug="phone"
        label={t("T-404")}
        type="tel"
        value={values.phone}
        onValue={(value) => setValues({ ...values, phone: value })}
        autoComplete="tel"
        error={state.errors.phone}
      />
      <ContactField
        id="personalEmail"
        slug="personal-email"
        label={t("T-405")}
        type="email"
        value={values.personalEmail}
        onValue={(value) => setValues({ ...values, personalEmail: value })}
        autoComplete="email"
        error={state.errors.personalEmail}
      />
      <ContactField
        id="cardUid"
        slug="card-uid"
        label={t("T-4100")}
        help={t("T-4101")}
        required
        value={values.cardUid}
        onValue={(value) => setValues({ ...values, cardUid: value })}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        error={state.errors.cardUid}
      />
    </SettingsForm>
  );
}

export function PreferencesForm({
  items,
}: {
  items: { name: string; label: string; description?: string; checked: boolean }[];
}) {
  const [values, setValues] = useState<Record<string, boolean>>(
    Object.fromEntries(items.map((item) => [item.name, item.checked])),
  );
  const settings = useSettingsForm<PreferencesState>(updatePreferencesAction, { status: "idle" });
  return (
    <SettingsForm {...settings} submit={t("T-1083")} done={t("T-1082")}>
      <legend className="sr-only">{t("T-1079")}</legend>
      {items.map((item) => (
        <label key={item.name} className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            name={item.name}
            type="checkbox"
            checked={values[item.name]}
            onChange={(event) => setValues({ ...values, [item.name]: event.target.checked })}
            className="size-5 shrink-0 accent-oe-navy"
          />
          <span className="flex flex-col gap-1">
            <span>{item.label}</span>
            {item.description ? (
              <span className="text-sm font-normal text-tinta-suave">{item.description}</span>
            ) : null}
          </span>
        </label>
      ))}
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-1081")}</p>
    </SettingsForm>
  );
}
