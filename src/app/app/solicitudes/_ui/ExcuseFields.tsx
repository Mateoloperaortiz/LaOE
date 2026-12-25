"use client";

import { useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { inputClass } from "@/shared/ui/field-class";
import type { CauseOption, OccasionOption } from "../request-types";
import { describedControl, FieldError, LabeledField } from "./fields";

export function ExcuseFields({
  occasions,
  initialOccasionId,
  causes,
  errors,
  lateOccasionId,
}: {
  occasions: OccasionOption[];
  initialOccasionId: string;
  causes: CauseOption[];
  errors: Record<string, string>;
  /** La ocasión cuyo plazo venció con el formulario abierto; el servidor permite volver a intentar. */
  lateOccasionId: string | undefined;
}) {
  const [occasionId, setOccasionId] = useState(initialOccasionId);
  const [lateSubmission, setLateSubmission] = useState(false);
  const [cause, setCause] = useState("");
  const [occasionLabel, causeLabel] = tList("T-2218");
  const occasion = occasions.find((item) => item.id === occasionId);
  const late = occasion && (occasion.late || lateOccasionId === occasion.id);
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor="excuse-occasion" className="text-sm font-semibold">
          {occasionLabel}
        </label>
        <select
          id="excuse-occasion"
          name="occasionId"
          required
          value={occasionId}
          onChange={(event) => {
            setOccasionId(event.target.value);
            setLateSubmission(false);
          }}
          aria-invalid={Boolean(errors.occasionId)}
          aria-describedby={
            errors.occasionId ? "excuse-occasion-error excuse-details" : "excuse-details"
          }
          className={inputClass}
        >
          <option value="">{t("T-5311")}</option>
          {occasions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.optionLabel}
            </option>
          ))}
        </select>
        <div id="excuse-details" aria-live="polite" aria-atomic="true">
          {occasion ? (
            <div className="flex flex-col gap-1 rounded-control bg-relleno p-3 text-sm">
              <span className="font-semibold">{occasion.label}</span>
              <span>{t("T-5306", { fecha: occasion.deadline })}</span>
              {late ? <strong>{t("T-2338")}</strong> : null}
            </div>
          ) : null}
        </div>
        {occasions.length === 0 ? <p className="text-sm text-tinta-suave">{t("T-2224")}</p> : null}
        <FieldError id="excuse-occasion-error" message={errors.occasionId} />
        {late ? (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="lateSubmission"
              aria-invalid={lateOccasionId === occasionId && !lateSubmission}
              required
              checked={lateSubmission}
              onChange={(event) => setLateSubmission(event.target.checked)}
            />
            <span>{t("T-2336")}</span>
          </label>
        ) : null}
      </div>
      <LabeledField
        id="excuse-cause"
        label={causeLabel}
        error={errors.cause}
        className="flex min-w-0 flex-col gap-2"
      >
        <select
          id="excuse-cause"
          name="cause"
          required
          value={cause}
          onChange={(event) => setCause(event.target.value)}
          {...describedControl("excuse-cause", errors.cause)}
        >
          <option value="">—</option>
          {causes.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
      </LabeledField>
    </div>
  );
}
