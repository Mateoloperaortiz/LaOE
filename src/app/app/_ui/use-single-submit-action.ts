"use client";

import { type SubmitEvent, useRef } from "react";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";

/**
 * `useGuardedActionState` sin dobles envíos. `pending` llega con el siguiente render y dos toques
 * seguidos se le adelantan: por eso el envío en curso se anota en un ref.
 */
export function useSingleSubmitAction<State>(
  send: (previous: State, data: FormData) => Promise<State>,
  initial: State,
  onRejected: () => State,
) {
  const sending = useRef(false);
  const [state, action, pending] = useGuardedActionState(
    async (previous: State, data: FormData) => {
      try {
        return await send(previous, data);
      } finally {
        sending.current = false;
      }
    },
    initial,
    onRejected,
  );
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (sending.current) event.preventDefault();
    else sending.current = true;
  };
  return { state, action, pending, onSubmit };
}
