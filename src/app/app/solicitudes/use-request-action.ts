"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useRef } from "react";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import type { RequestActionState } from "./form-state";

/** Envía un trámite una sola vez y, si quedó, vuelve a la lista. Si no se pudo enviar, deja `failure`. */
export function useRequestAction(
  send: (previous: RequestActionState, data: FormData) => Promise<RequestActionState>,
  successHref: string,
  failure: string,
) {
  const router = useRouter();
  const sending = useRef(false);
  const [state, action, pending] = useGuardedActionState<RequestActionState>(
    async (previous, data) => {
      try {
        const result = await send(previous, data);
        if (result.success) router.replace(successHref, { scroll: false });
        return result;
      } finally {
        sending.current = false;
      }
    },
    {},
    () => ({ error: failure }),
  );
  const blocked = pending || Boolean(state.success);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (sending.current || blocked) event.preventDefault();
    else sending.current = true;
  };
  return { state, action, pending, blocked, onSubmit };
}
