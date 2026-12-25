"use client";

import type { ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";
import { t } from "@/shared/copy/client";

/** Conserva el submitter de los formularios con varias decisiones y evita envíos repetidos. */
export function SubmitButton({
  children,
  disabled,
  type = "submit",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button {...props} type={type} disabled={disabled || pending} aria-busy={pending}>
      {pending ? t("T-1501") : children}
    </button>
  );
}
