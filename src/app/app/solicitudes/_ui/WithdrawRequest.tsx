"use client";

import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { useErrorFocus } from "@/shared/ui/use-error-focus";
import { withdrawRequestAction } from "../actions";
import { useRequestAction } from "../use-request-action";

export function WithdrawRequest({
  requestId,
  successHref,
}: {
  requestId: string;
  successHref: string;
}) {
  const { state, action, pending, blocked, onSubmit } = useRequestAction(
    withdrawRequestAction,
    successHref,
    t("T-1595"),
  );
  const form = useErrorFocus(state.error ? state : null);
  return (
    <ActionForm
      ref={form}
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
        <p role="alert" tabIndex={-1}>
          {state.error}
        </p>
      ) : null}
    </ActionForm>
  );
}
