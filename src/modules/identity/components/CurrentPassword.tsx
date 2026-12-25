"use client";

import { type FocusEvent, useState } from "react";
import { t, tList } from "@/shared/copy/client";

export function CurrentPassword({
  id,
  errorId,
  error,
}: {
  id: string;
  errorId: string;
  error: string | null;
}) {
  const [visible, setVisible] = useState(false);
  function hideOnExit(event: FocusEvent<HTMLInputElement | HTMLButtonElement>) {
    if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setVisible(false);
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="eyebrow">
        {t("T-2094")}
      </label>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          onBlur={hideOnExit}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-full rounded-xl border border-borde bg-fondo py-3 pr-24 pl-4 text-tinta"
        />
        <button
          type="button"
          onBlur={hideOnExit}
          aria-controls={id}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2 text-sm font-semibold text-enlace underline-offset-4 hover:underline"
          onClick={() => setVisible(!visible)}
        >
          {tList("T-5555")[visible ? 1 : 0]}
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="rounded-lg px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      ) : null}
    </div>
  );
}
