import type { ComponentProps } from "react";

type FieldProps = { id: string; errorId: string; label: string; error: string | null };

const inputClass =
  "rounded-xl border-2 border-borde bg-fondo px-4 py-3 text-lg text-tinta focus:border-titulo focus:outline-none";

function SignInField({
  id,
  errorId,
  label,
  error,
  className,
  ...input
}: FieldProps & ComponentProps<"input">) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="eyebrow">
        {label}
      </label>
      <input
        id={id}
        {...input}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={className ? `${inputClass} ${className}` : inputClass}
      />
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="rounded-lg bg-oe-orange px-3 py-2 text-sm font-semibold text-oe-navy"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

type EmailFieldProps = {
  label: string;
  error: string | null;
  defaultValue: string;
  /** `username` cuando va con la contraseña, para que el gestor la reconozca. */
  autoComplete: "email" | "username";
};

export function EmailField({ autoComplete, ...props }: EmailFieldProps) {
  return (
    <SignInField
      id="email"
      errorId="email-error"
      name="email"
      type="email"
      inputMode="email"
      autoComplete={autoComplete}
      {...props}
    />
  );
}

export function CodeField(props: FieldProps) {
  return (
    <SignInField
      {...props}
      name="code"
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      className="font-display text-3xl tracking-[0.3em]"
    />
  );
}
