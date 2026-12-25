"use client";

import { type ChangeEvent, useState } from "react";
import type { brandFormFor } from "@/modules/crm";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { registerBrandAction } from "./actions";

type Options = NonNullable<Awaited<ReturnType<typeof brandFormFor>>>;

export function BriefForm({
  options,
  id,
  today,
  actorId,
  labels,
}: {
  options: Options;
  id: string;
  today: string;
  actorId: string;
  labels: {
    fields: readonly string[];
    hints: readonly string[];
    instructions: readonly string[];
    sections: readonly string[];
    submit: string;
  };
}) {
  const { committee, contracts, marketing, liaisons } = options;
  const [, brand, agreement, contract, external, date, title, channel, due, director, liaison] =
    labels.fields;
  const [contractHint, none, contentHint] = labels.hints;
  const [brief, free, requirements, help] = labels.instructions;
  const [, content, owners] = labels.sections;
  const [error, action, pending] = useGuardedActionState(
    registerBrandAction,
    "",
    ({ message }) => message,
  );
  // React reinicia los campos al resolver la acción. Los valores controlados sobreviven
  // al rechazo de la red, a una fecha inválida y al cambio entre los dos tipos de minuta.
  const [values, setValues] = useState<Record<string, string>>({
    marketingId: actorId,
    liaisonId: liaisons.length === 1 ? (liaisons[0]?.id ?? "") : "",
  });
  const [freeRein, setFreeRein] = useState(false);
  function bind(name: string) {
    return {
      id: name,
      name,
      value: values[name] ?? "",
      onChange: (
        event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
      ) => {
        setValues({ ...values, [name]: event.currentTarget.value });
      },
    };
  }
  const signedOn =
    contracts.find((item) => item.id === values.contractId)?.signedOn ?? values.signedOn;
  return (
    <form action={action} className="grid min-w-0 gap-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="committeeId" value={committee.id} />
      <div className="grid min-w-0 gap-6 rounded-tarjeta bg-superficie p-4 sm:p-6 lg:grid-cols-2 lg:gap-8">
        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-4 text-seccion font-semibold">{agreement}</legend>
          <Field id="brand" label={brand}>
            <TextInput {...bind("brand")} required maxLength={140} />
          </Field>
          {contracts.length > 0 && (
            <Field id="contractId" label={contract} help={contractHint}>
              <Select {...bind("contractId")}>
                <option value="">{none}</option>
                {contracts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} · {item.signedOn}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {!values.contractId && (
            <>
              <Field id="agreementRef" label={external}>
                <TextInput {...bind("agreementRef")} required maxLength={200} />
              </Field>
              <Field id="signedOn" label={date}>
                <TextInput {...bind("signedOn")} type="date" max={today} required />
              </Field>
            </>
          )}
          <h2 className="mt-2">{owners}</h2>
          <Field id="marketingId" label={director}>
            <Select {...bind("marketingId")} required>
              {marketing.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="liaisonId" label={liaison}>
            <Select {...bind("liaisonId")} required>
              {liaisons.length > 1 && <option value="">—</option>}
              {liaisons.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        </fieldset>
        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-4 text-seccion font-semibold">{content}</legend>
          <Field id="title" label={title} help={contentHint}>
            <TextInput {...bind("title")} minLength={2} maxLength={240} required />
          </Field>
          <Field id="channel" label={channel}>
            <TextInput {...bind("channel")} required maxLength={120} />
          </Field>
          <Field id="dueOn" label={due}>
            <TextInput {...bind("dueOn")} type="date" min={signedOn || undefined} required />
          </Field>
          <h2 className="mt-2">{brief}</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-cuerpo">
            <input
              type="checkbox"
              className="size-5 accent-[var(--accion)]"
              name="freeRein"
              checked={freeRein}
              onChange={(event) => setFreeRein(event.currentTarget.checked)}
            />
            {free}
          </label>
          {!freeRein && (
            <Field id="requirements" label={requirements} help={help}>
              <TextArea {...bind("requirements")} required rows={4} maxLength={3000} />
            </Field>
          )}
        </fieldset>
      </div>
      {error && <Banner title={error} tone="error" />}
      <Button type="submit" className="sm:justify-self-end" disabled={pending}>
        {labels.submit}
      </Button>
    </form>
  );
}
