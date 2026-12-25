"use client";

import type { ReactNode } from "react";
import { t, tList } from "@/shared/copy/client";
import { Checkbox, FieldError, TextField } from "./fields";

export function ResignationFields({
  policyReady,
  policyNotice,
  errors,
}: {
  /** Mientras la política esté pendiente no se pueden dar estas autorizaciones. */
  policyReady: boolean;
  policyNotice: ReactNode;
  errors: Record<string, string>;
}) {
  const [gallery, contact] = tList("T-888");
  return (
    <>
      <div className="flex flex-col gap-2 rounded-xl border border-borde p-3">
        <label htmlFor="memorial" className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox
            id="memorial"
            name="memorialConsent"
            className="size-5 shrink-0 accent-oe-navy"
            disabled={!policyReady}
          />
          {gallery}
        </label>
        <label htmlFor="contact" className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox
            id="contact"
            name="contactConsent"
            className="size-5 shrink-0 accent-oe-navy"
            disabled={!policyReady}
          />
          {contact}
        </label>
        {policyNotice}
      </div>
      <TextField
        id="personal-email"
        name="personalEmail"
        type="email"
        maxLength={254}
        label={t("T-889")}
        error={errors.personalEmail}
      />
      <div className="flex flex-col gap-2 rounded-xl border border-oe-orange p-3">
        <label htmlFor="confirm" className="flex min-h-11 items-start gap-3 text-sm">
          <Checkbox
            id="confirm"
            name="confirm"
            className="mt-1 size-5 shrink-0 accent-oe-navy"
            required
            aria-invalid={Boolean(errors.confirm)}
            aria-describedby={errors.confirm ? "confirm-error" : undefined}
          />
          {t("T-890")}
        </label>
        <FieldError id="confirm-error" message={errors.confirm} />
      </div>
    </>
  );
}
