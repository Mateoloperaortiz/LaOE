"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import type { ChallengeSubmitReply, SubmitDenial } from "../gamification-types";

/** Lo que recibe cada formulario de un reto: a cuál responde y la acción que lo entrega. */
export type SubmissionProps = {
  challengeId: string;
  onSubmit: (input: unknown) => Promise<ChallengeSubmitReply>;
};

/** Las negativas por lo que se escribió: cada formulario trae su texto. */
type ContentDenial = "INVALID_INPUT" | "INCOMPLETE";

const ERROR_COPY: Record<Exclude<SubmitDenial, ContentDenial>, ClientCopyCode> = {
  DISABLED: "T-2442",
  NOT_FOUND: "T-2441",
  NOT_OPEN: "T-2438",
  NOT_ELIGIBLE: "T-2440",
  ALREADY: "T-2439",
  TERM_CLOSED: "T-2443",
  REQUEST_CONFLICT: "T-2444",
};

/**
 * El envío de un reto (ADR-067). El `requestId` se guarda en `sessionStorage` para que un reintento
 * sea la misma entrega y no una doble; llega vacío hasta que el navegador lo lee.
 */
export function useChallengeSubmission(
  { challengeId, onSubmit }: SubmissionProps,
  contentCopy: Record<ContentDenial, ClientCopyCode>,
) {
  const router = useRouter();
  const [requestId, setRequestId] = useState("");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState<ChallengeSubmitReply | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const key = `reto:${challengeId}:request`;
    const id = sessionStorage.getItem(key) || crypto.randomUUID();
    sessionStorage.setItem(key, id);
    setRequestId(id);
  }, [challengeId]);

  function send(content: Record<string, unknown>) {
    setMessage("");
    startTransition(async () => {
      try {
        const result = await onSubmit({ challengeId, requestId, ...content });
        setReply(result);
        if (result.ok) router.refresh();
        else setMessage(t({ ...ERROR_COPY, ...contentCopy }[result.reason]));
      } catch {
        // La acción no respondió (ADR-118): no es que falten respuestas.
        setMessage(t("T-3253"));
      }
    });
  }

  return { ready: !pending && requestId !== "", pending, message, setMessage, reply, send };
}

export function SubmissionStatus({ pending, message }: { pending: boolean; message: string }) {
  return (
    <output className="block min-h-6 text-sm font-semibold" aria-live="polite" aria-atomic="true">
      {pending ? tList("T-2410")[1] : null}
      {message ? (
        <span role="alert" className="inline-block rounded-lg bg-oe-orange px-2 py-1 text-oe-navy">
          {message}
        </span>
      ) : null}
    </output>
  );
}
