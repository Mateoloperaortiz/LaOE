import type { FormField } from "@/modules/forms";

// Campos tipados de un formulario propio, pintados en el servidor con controles nativos (sin JS):
// los mismos en el formulario público, en el de miembros y en la inscripción a una convocatoria.

interface FieldLabels {
  required: string;
  multiHelp: string;
  dateHelp: string;
  /** Extremos de una calificación de 1 a 5 ("Muy mal · Excelente"). */
  rating?: [string, string];
}

const defaultInputClass =
  "w-full rounded-xl border border-borde bg-fondo px-3 py-2 text-base text-tinta focus:outline-none focus:ring-2 focus:ring-oe-blue";

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function RatingScale({
  id,
  name,
  required,
  value,
  ends,
}: {
  id: string;
  name: string;
  required: boolean;
  value: unknown;
  ends: FieldLabels["rating"];
}) {
  const chosen = String(value ?? "");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        {["1", "2", "3", "4", "5"].map((option) => (
          <label key={option} htmlFor={`${id}-${option}`} className="flex items-center gap-1">
            <input
              id={`${id}-${option}`}
              name={name}
              type="radio"
              value={option}
              defaultChecked={chosen === option}
              required={required}
              className="size-5"
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {ends ? (
        <div className="flex max-w-[15rem] justify-between text-sm text-tinta-suave">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      ) : null}
    </div>
  );
}

function OptionChecklist({
  id,
  name,
  options = [],
  value,
}: {
  id: string;
  name: string;
  options: FormField["options"];
  value: unknown;
}) {
  const chosen: unknown[] = Array.isArray(value) ? value : [];
  return options.map((option) => {
    const optionId = `${id}-${option.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
    return (
      <label key={option} htmlFor={optionId} className="flex items-center gap-3">
        <input
          id={optionId}
          name={name}
          type="checkbox"
          value={option}
          defaultChecked={chosen.includes(option)}
          className="size-5"
        />
        <span>{option}</span>
      </label>
    );
  });
}

const INPUT_ATTRIBUTES: Partial<Record<FormField["type"], { type: string; autoComplete: string }>> =
  {
    EMAIL: { type: "email", autoComplete: "email" },
    PHONE: { type: "tel", autoComplete: "tel" },
    DATE: { type: "date", autoComplete: "off" },
  };

function TextControl({
  field,
  id,
  name,
  className,
  ...shared
}: {
  field: FormField;
  id: string;
  name: string;
  className: string;
  required: boolean;
  defaultValue: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}) {
  if (field.type === "TEXTAREA") {
    return <textarea id={id} name={name} rows={5} {...shared} className={className} />;
  }
  if (field.type === "SELECT") {
    return (
      <select id={id} name={name} {...shared} className={className}>
        <option value="">—</option>
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  const { type, autoComplete } = INPUT_ATTRIBUTES[field.type] ?? {
    type: "text",
    autoComplete: "off",
  };
  return (
    <input
      id={id}
      name={name}
      type={type}
      {...shared}
      autoComplete={autoComplete}
      className={className}
    />
  );
}

function defaultHelp(type: FormField["type"], labels: FieldLabels): string | null {
  switch (type) {
    case "MULTISELECT":
      return labels.multiHelp;
    case "DATE":
      return labels.dateHelp;
    default:
      return null;
  }
}

function FieldItem({
  field,
  value,
  error,
  labels,
  inputClass,
}: {
  field: FormField;
  value: unknown;
  error: string | undefined;
  labels: FieldLabels;
  inputClass: string;
}) {
  const name = `f.${field.key}`;
  const id = `campo-${field.key}`;
  const describedBy =
    [field.help ? `${id}-ayuda` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined;
  const invalid = error ? true : undefined;
  const title = (
    <>
      {field.label}
      {field.required ? <span aria-hidden="true"> *</span> : null}
    </>
  );
  const helpText = field.help ?? defaultHelp(field.type, labels);
  const help = helpText ? (
    <span id={`${id}-ayuda`} className="text-sm text-tinta-suave">
      {helpText}
    </span>
  ) : null;
  const errorText = error ? (
    <span id={`${id}-error`} role="alert" className="text-sm font-semibold text-oe-orange">
      {error}
    </span>
  ) : null;

  if (field.type === "CHECKBOX") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="flex items-start gap-3">
          <input
            id={id}
            name={name}
            type="checkbox"
            defaultChecked={value === true || value === "on"}
            aria-required={field.required || undefined}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            className="mt-1 size-5"
          />
          <span className="font-semibold">{title}</span>
        </label>
        {help}
        {errorText}
      </div>
    );
  }
  if (field.type === "RATING" || field.type === "MULTISELECT") {
    return (
      <fieldset className="flex flex-col gap-2" aria-describedby={describedBy}>
        <legend className="font-semibold">{title}</legend>
        {help}
        {field.type === "RATING" ? (
          <RatingScale
            id={id}
            name={name}
            required={field.required}
            value={value}
            ends={labels.rating}
          />
        ) : (
          <OptionChecklist id={id} name={name} options={field.options} value={value} />
        )}
        {errorText}
      </fieldset>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>
        <span className="font-semibold">{title}</span>
      </label>
      {help}
      <TextControl
        field={field}
        id={id}
        name={name}
        className={inputClass}
        required={field.required}
        defaultValue={readString(value)}
        aria-describedby={describedBy}
        aria-invalid={invalid}
      />
      {errorText}
    </div>
  );
}

export function FormFields({
  fields,
  values = {},
  errors = {},
  labels,
  inputClass = defaultInputClass,
}: {
  fields: FormField[];
  values?: Record<string, unknown>;
  errors?: Record<string, string>;
  labels: FieldLabels;
  inputClass?: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      {fields.map((field) => (
        <FieldItem
          key={field.key}
          field={field}
          value={values[field.key]}
          error={errors[field.key]}
          labels={labels}
          inputClass={inputClass}
        />
      ))}
    </div>
  );
}
