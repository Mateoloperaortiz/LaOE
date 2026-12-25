"use client";

import { useRouter } from "next/navigation";
import type { SubmitEvent } from "react";
import type { RequestActionState } from "@/app/_lib/request-types";
import { useSingleSubmitAction } from "../_ui/use-single-submit-action";

/** Envía un trámite una sola vez y, si quedó, vuelve a la lista. Si no se pudo enviar, deja `failure`. */
export function useRequestAction(
  send: (previous: RequestActionState, data: FormData) => Promise<RequestActionState>,
  successHref: string,
  failure: string,
) {
  const router = useRouter();
  const {
    state,
    action,
    pending,
    onSubmit: submitOnce,
  } = useSingleSubmitAction<RequestActionState>(
    async (previous, data) => {
      const result = await send(previous, data);
      if (result.success) router.replace(successHref, { scroll: false });
      return result;
    },
    {},
    () => ({ error: failure }),
  );
  const blocked = pending || Boolean(state.success);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (blocked) event.preventDefault();
    else submitOnce(event);
  };
  return { state, action, pending, blocked, onSubmit };
}
