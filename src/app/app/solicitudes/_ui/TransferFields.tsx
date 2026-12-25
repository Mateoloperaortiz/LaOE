"use client";

import { useState } from "react";
import { t } from "@/shared/copy/client";
import { inputClass } from "@/shared/ui/field-class";
import type { CommitteeOption } from "../request-types";
import { FieldError } from "./fields";

export function TransferFields({
  current,
  other,
  errors,
}: {
  current: CommitteeOption[];
  other: CommitteeOption[];
  errors: Record<string, string>;
}) {
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <CommitteeChoices
        name="leaveCommitteeIds"
        label={t("T-884")}
        options={current}
        error={errors.leaveCommitteeIds}
      />
      <CommitteeChoices
        name="joinCommitteeIds"
        label={t("T-885")}
        options={other}
        error={errors.joinCommitteeIds}
      />
    </div>
  );
}

function CommitteeChoices({
  name,
  label,
  options,
  error,
}: {
  name: string;
  label: string;
  options: CommitteeOption[];
  error?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const normalized = query.trim().toLocaleLowerCase("es");
  const matches = (option: CommitteeOption) =>
    option.name.toLocaleLowerCase("es").includes(normalized);
  return (
    <fieldset
      className="min-w-0 rounded-xl border border-borde p-3"
      aria-describedby={error ? `${name}-error` : undefined}
    >
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-col gap-2">
        {options.length > 10 ? (
          <label htmlFor={`${name}-search`} className="flex flex-col gap-1 text-sm">
            {t("T-1589")}
            <input
              id={`${name}-search`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={inputClass}
            />
          </label>
        ) : null}
        <p aria-live="polite" className="text-xs text-tinta-suave">
          {t("T-1590", { n: selected.length })}
        </p>
        <div className="grid max-h-72 gap-1 overflow-y-auto">
          {options.map((option) => (
            <label
              key={option.id}
              htmlFor={`${name}-${option.id}`}
              hidden={!matches(option)}
              className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm has-[:checked]:bg-fondo-suave [&[hidden]]:hidden"
            >
              <input
                id={`${name}-${option.id}`}
                name={name}
                type="checkbox"
                value={option.id}
                checked={selected.includes(option.id)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, option.id]
                      : selected.filter((id) => id !== option.id),
                  )
                }
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${name}-error` : undefined}
                className="size-5 shrink-0 accent-oe-navy"
              />
              <span className="min-w-0 break-words">{option.name}</span>
            </label>
          ))}
        </div>
        {!options.some(matches) ? (
          <p className="text-sm text-tinta-suave">
            {t(options.length === 0 ? "T-1592" : "T-1591")}
          </p>
        ) : null}
        <FieldError id={`${name}-error`} message={error} />
      </div>
    </fieldset>
  );
}
