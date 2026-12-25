"use client";

import { type ComponentProps, type ReactNode, useState } from "react";
import type { Computation } from "@/modules/permanence";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { LabeledControl } from "@/shared/ui/LabeledField";
import { ErrorNotice } from "@/shared/ui/Notice";

// Formulario de un criterio (ADR-036): los campos de parámetros cambian con el cálculo. Recibe
// todos los textos por props para no cargar el diccionario en el cliente.

const OCCASION_COMPUTATIONS: readonly Computation[] = [
  "CHECKIN_COUNT",
  "CHECKIN_THRESHOLD",
  "CHECKIN_RATE",
  "COMPOSITE",
];
const GROUP_COMPUTATIONS: readonly Computation[] = ["GROUP_EVALUATED", "COMPOSITE"];

export interface RuleFormValues {
  id: string | null;
  key: string;
  label: string;
  description: string;
  weight: string;
  appliesTo: string;
  computation: Computation;
  sortOrder: string;
  params: Record<string, string>;
}

type Option = { value: string; label: string };

export interface RuleFormLabels {
  fields: string[]; // T-716: clave, nombre, descripción, peso, aplica a, cálculo, orden
  appliesTo: Option[];
  computations: Array<Option & { value: Computation; help: string }>;
  occasionParams: string[]; // T-720
  newMembersFilters: Option[];
  committeeFilters: Option[];
  categories: Option[];
  kinds: Option[];
  any: string;
  groupParams: string[]; // T-723
  groupModes: Option[];
  groupKinds: Option[];
  eitherEvidence: string;
  alsoCounts: string; // T-2615
  alsoCountsHelp: string; // T-2616
  mandatory: string;
  tiersHelp: string;
  expectedHelp: string;
  save: string;
  cancel: string;
}

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  values: RuleFormValues;
  hidden: Record<string, string>;
  committeeScoped: boolean;
  labels: RuleFormLabels;
  cancelHref: string;
  error: string | null;
};

type Params = RuleFormValues["params"];

function FieldShell({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string | undefined;
  help?: string | undefined;
  children: ReactNode;
}) {
  return (
    <LabeledControl id={id} label={label}>
      {children}
      {help ? (
        <p id={`${id}-help`} className="text-sm text-tinta-suave">
          {help}
        </p>
      ) : null}
    </LabeledControl>
  );
}

type FieldTexts = { label: string | undefined; help?: string | undefined };

function InputField({
  name,
  label,
  help,
  ...input
}: FieldTexts & { name: string } & ComponentProps<"input">) {
  const id = `campo-${name}`;
  return (
    <FieldShell id={id} label={label} help={help}>
      <input id={id} name={name} {...input} className={inputClass} />
    </FieldShell>
  );
}

function SelectField({
  name,
  label,
  help,
  options,
  empty,
  ...select
}: FieldTexts & {
  name: string;
  options: Option[];
  empty?: string | undefined;
} & ComponentProps<"select">) {
  const id = `campo-${name}`;
  return (
    <FieldShell id={id} label={label} help={help}>
      <select id={id} name={name} {...select} className={inputClass}>
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

function ParamsGroup({ legend, children }: { legend: string | undefined; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-borde p-3">
      <legend className="eyebrow px-1 text-xs">{legend}</legend>
      {children}
    </fieldset>
  );
}

function OccasionFields({
  computation,
  committeeScoped,
  params,
  labels,
}: {
  computation: Computation;
  committeeScoped: boolean;
  params: Params;
  labels: RuleFormLabels;
}) {
  const [
    categoryLabel,
    kindLabel,
    committeeLabel,
    newMembersLabel,
    ,
    perUnitLabel,
    minCountLabel,
    expectedCountLabel,
  ] = labels.occasionParams;
  if (computation === "CHECKIN_RATE") {
    return (
      <SelectField
        name="category"
        label={categoryLabel}
        defaultValue={params.category ?? "COMMITTEE_MEETING"}
        options={labels.categories}
      />
    );
  }
  return (
    <>
      <SelectField
        name="category"
        label={categoryLabel}
        defaultValue={params.category ?? ""}
        options={labels.categories}
        empty={labels.any}
      />
      <SelectField
        name="kind"
        label={kindLabel}
        defaultValue={params.kind ?? ""}
        options={labels.kinds}
        empty={labels.any}
      />
      {committeeScoped ? (
        <SelectField
          name="committee"
          label={committeeLabel}
          defaultValue={params.committee ?? "ANY"}
          options={labels.committeeFilters}
        />
      ) : null}
      <SelectField
        name="newMembersOnly"
        label={newMembersLabel}
        defaultValue={params.newMembersOnly ?? "ANY"}
        options={labels.newMembersFilters}
      />
      {computation === "CHECKIN_COUNT" ? (
        <InputField
          name="perUnit"
          label={perUnitLabel}
          type="number"
          step="0.5"
          min="0.5"
          defaultValue={params.perUnit ?? ""}
          required
        />
      ) : (
        <InputField
          name="minCount"
          label={minCountLabel}
          type="number"
          min="1"
          defaultValue={params.minCount ?? ""}
          required
        />
      )}
      <InputField
        name="expectedCount"
        label={expectedCountLabel}
        help={labels.expectedHelp}
        type="number"
        min="0"
        defaultValue={params.expectedCount ?? ""}
      />
    </>
  );
}

function GroupModeFields({
  mode,
  onModeChange,
  params,
  labels,
}: {
  mode: string;
  onModeChange: (mode: string) => void;
  params: Params;
  labels: RuleFormLabels;
}) {
  const [, , modeLabel, perGroupLabel, tiersLabel] = labels.groupParams;
  return (
    <>
      <SelectField
        name="mode"
        label={modeLabel}
        value={mode}
        onChange={(event) => onModeChange(event.target.value)}
        options={labels.groupModes}
      />
      {mode === "PER_GROUP" ? (
        <InputField
          name="perGroup"
          label={perGroupLabel}
          type="number"
          step="0.5"
          min="0.5"
          defaultValue={params.perGroup ?? ""}
          required
        />
      ) : null}
      {mode === "TIERS" ? (
        <FieldShell id="campo-tiers" label={tiersLabel} help={labels.tiersHelp}>
          <textarea
            id="campo-tiers"
            name="tiers"
            defaultValue={params.tiers ?? ""}
            rows={3}
            required
            className={`${inputClass} font-mono text-sm`}
          />
        </FieldShell>
      ) : null}
    </>
  );
}

/**
 * Los otros tipos que también cumplen. Un criterio GAP que nace aquí trae marcado el GT de
 * macroevento, porque el GT cumple siempre el GAP (ADR-071); uno guardado conserva lo que GH dejó,
 * aunque sea vacío.
 */
function AlsoCountsFields({
  groupKind,
  saved,
  labels,
}: {
  groupKind: string;
  saved: string | undefined;
  labels: RuleFormLabels;
}) {
  const checked = (saved ?? (groupKind === "GAP" ? "GT_MACROEVENT" : "")).split(",");
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 block text-sm font-semibold">{labels.alsoCounts}</legend>
      <p className="text-sm text-tinta-suave">{labels.alsoCountsHelp}</p>
      {labels.groupKinds
        .filter((option) => option.value !== groupKind)
        .map((option) => (
          <label key={`${groupKind}-${option.value}`} className="flex items-center gap-2">
            <input
              type="checkbox"
              name="alsoCounts"
              value={option.value}
              defaultChecked={checked.includes(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
    </fieldset>
  );
}

/** Lo que no depende del cálculo. */
function BasicFields({ values, labels }: Pick<Props, "values" | "labels">) {
  const [keyLabel, nameLabel, descriptionLabel, weightLabel, appliesToLabel, , sortOrderLabel] =
    labels.fields;
  return (
    <>
      <InputField
        name="key"
        label={keyLabel}
        defaultValue={values.key}
        required
        pattern="[a-z0-9-]{2,40}"
      />
      <InputField name="label" label={nameLabel} defaultValue={values.label} required />
      <FieldShell id="campo-description" label={descriptionLabel}>
        <textarea
          id="campo-description"
          name="description"
          defaultValue={values.description}
          rows={2}
          className={inputClass}
        />
      </FieldShell>
      <div className="grid grid-cols-2 gap-4">
        <InputField
          name="weight"
          label={weightLabel}
          type="number"
          step="0.5"
          min="0"
          max="100"
          defaultValue={values.weight}
          required
        />
        <InputField
          name="sortOrder"
          label={sortOrderLabel}
          type="number"
          min="0"
          defaultValue={values.sortOrder}
        />
      </div>
      <SelectField
        name="appliesTo"
        label={appliesToLabel}
        defaultValue={values.appliesTo}
        options={labels.appliesTo}
      />
    </>
  );
}

export function RuleForm({
  action,
  values,
  hidden,
  committeeScoped,
  labels,
  cancelHref,
  error,
}: Props) {
  const { params } = values;
  // El tipo y el modo del grupo viven aquí para que no se pierdan al cambiar de cálculo y volver.
  const [computation, setComputation] = useState<Computation>(values.computation);
  const [mode, setMode] = useState(params.mode ?? "FIXED");
  const [groupKind, setGroupKind] = useState(params.groupKind ?? "GAP");
  const [groupKindLabel, codeLabel] = labels.groupParams;
  const computationOption = (value: Computation) =>
    labels.computations.find((item) => item.value === value);
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <AdminFormBody>
        <HiddenFields values={hidden} />
        <ErrorNotice>{error}</ErrorNotice>
        <BasicFields values={values} labels={labels} />
        <SelectField
          name="computation"
          label={labels.fields[5]}
          help={computationOption(computation)?.help}
          value={computation}
          onChange={(event) => setComputation(event.target.value as Computation)}
          options={labels.computations}
        />

        {computation === "COMPOSITE" ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="eitherEvidence"
              defaultChecked={params.eitherEvidence === "true"}
            />
            {labels.eitherEvidence}
          </label>
        ) : null}

        {OCCASION_COMPUTATIONS.includes(computation) ? (
          <ParamsGroup
            key={`ocasiones-${computation}`}
            legend={computationOption("CHECKIN_COUNT")?.label}
          >
            <OccasionFields
              computation={computation}
              committeeScoped={committeeScoped}
              params={params}
              labels={labels}
            />
          </ParamsGroup>
        ) : null}

        {GROUP_COMPUTATIONS.includes(computation) ? (
          <ParamsGroup
            key={`grupo-${computation}`}
            legend={computationOption("GROUP_EVALUATED")?.label}
          >
            <SelectField
              name="groupKind"
              label={groupKindLabel}
              value={groupKind}
              onChange={(event) => setGroupKind(event.target.value)}
              options={labels.groupKinds}
            />
            <InputField
              name="code"
              label={codeLabel}
              defaultValue={params.code ?? ""}
              pattern="[A-Z0-9-]{2,20}"
            />
            {computation === "GROUP_EVALUATED" ? (
              <>
                <GroupModeFields
                  mode={mode}
                  onModeChange={setMode}
                  params={params}
                  labels={labels}
                />
                <AlsoCountsFields groupKind={groupKind} saved={params.alsoCounts} labels={labels} />
              </>
            ) : null}
          </ParamsGroup>
        ) : null}

        {computation === "LEADER_SCORE" ? (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="mandatory"
              defaultChecked={params.mandatory === "true"}
              className="size-4"
            />
            <span>{labels.mandatory}</span>
          </label>
        ) : null}

        <div className="flex items-center gap-3">
          <AdminSubmitButton type="submit" className="boton-calido">
            {labels.save}
          </AdminSubmitButton>
          <Link href={cancelHref} className="boton-secundario">
            {labels.cancel}
          </Link>
        </div>
      </AdminFormBody>
    </ActionForm>
  );
}
