"use client";

import { useEffect, useRef } from "react";
import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { withdrawRequestAction } from "../actions";
import { useRequestAction } from "../use-request-action";

export function WithdrawRequest({
  requestId,
  successHref,
}: {
  requestId: string;
  successHref: string;
}) {
  const alertRef = useRef<HTMLParagraphElement>(null);
  const { state, action, pending, blocked, onSubmit } = useRequestAction(
    withdrawRequestAction,
    successHref,
    t("T-1595"),
  );
  useEffect(() => {
    if (state.error) alertRef.current?.focus();
  }, [state]);
  return (
    <ActionForm
      action={action}
      aria-busy={pending}
      onSubmit={onSubmit}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <button
        type="submit"
        className="boton-secundario min-h-11 self-start px-4 text-sm"
        disabled={blocked}
      >
        {pending ? t("T-1594") : t("T-878")}
      </button>
      <output className="sr-only">{pending ? t("T-1594") : ""}</output>
      {state.error ? (
        <p ref={alertRef} role="alert" tabIndex={-1}>
          {state.error}
        </p>
      ) : null}
    </ActionForm>
  );
}
