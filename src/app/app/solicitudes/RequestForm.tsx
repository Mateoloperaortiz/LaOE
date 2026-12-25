"use client";

import { type ReactNode, useEffect, useRef } from "react";
import type { RequestKind } from "@/modules/crm";
import { t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ExcuseFields } from "./_ui/ExcuseFields";
import { TextField } from "./_ui/fields";
import { ResignationFields } from "./_ui/ResignationFields";
import { TransferFields } from "./_ui/TransferFields";
import { createRequestAction, withdrawRequestAction } from "./actions";
import type { CauseOption, CommitteeOption, OccasionOption } from "./form-state";
import { useRequestAction } from "./use-request-action";

export function RequestForm({
  kind,
  title,
  explanation,
  committees,
  excuse,
  policyNotice,
  pendingNotice,
  closeHref,
  successHref,
}: {
  kind: RequestKind;
  title: string;
  explanation: string;
  committees: { current: CommitteeOption[]; other: CommitteeOption[] };
  /** Ocasiones que se pueden excusar y causales del Anexo 1 (ADR-060). */
  excuse: { occasions: OccasionOption[]; initialOccasionId: string; causes: CauseOption[] };
  policyNotice: ReactNode;
  /** Ya hay un trámite igual en revisión: el formulario se muestra, pero no se envía. */
  pendingNotice: string | null;
  closeHref: string;
  successHref: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { state, action, blocked, onSubmit } = useRequestAction(
    createRequestAction,
    successHref,
    t("T-1588"),
  );
  const errors = state.fieldErrors ?? {};
  const waiting = pendingNotice !== null;

  useEffect(() => {
    if (state.error) {
      const invalid = Array.from(
        formRef.current?.querySelectorAll<HTMLElement>('[aria-invalid="true"]:not(:disabled)') ??
          [],
      ).find((element) => element.getClientRects().length > 0);
      (invalid ?? formRef.current?.querySelector<HTMLElement>('[role="alert"]'))?.focus();
    }
  }, [state]);

  return (
    <section
      id={kind.toLowerCase()}
      aria-labelledby="request-title"
      className="member-request-form flex min-w-0 flex-col gap-5 rounded-2xl border border-borde bg-fondo p-4 sm:p-6"
    >
      <RequestHeader
        kind={kind}
        title={title}
        explanation={explanation}
        closeHref={closeHref}
        blocked={blocked}
      />
      {waiting && !state.success ? (
        <p className="rounded-xl border border-borde bg-fondo-suave p-3 text-sm">
          {pendingNotice}{" "}
          <a className="font-semibold underline" href="#solicitudes">
            {t("T-1598")}
          </a>
        </p>
      ) : null}
      <ActionForm
        ref={formRef}
        action={action}
        noValidate
        aria-label={t("T-1593")}
        aria-describedby="request-explanation"
        aria-busy={blocked}
        onReset={(event) => event.preventDefault()}
        onSubmit={(event) => {
          if (waiting) event.preventDefault();
          else onSubmit(event);
        }}
      >
        {state.error ? (
          <p
            role="alert"
            tabIndex={-1}
            className="mb-4 rounded-xl border border-oe-orange bg-fondo-suave p-3 text-sm font-semibold"
          >
            {state.error}
          </p>
        ) : null}
        <fieldset disabled={blocked || waiting} className="flex min-w-0 flex-col gap-5">
          <input type="hidden" name="kind" value={kind} />
          {kind === "EXCUSE" ? (
            <ExcuseFields {...excuse} errors={errors} lateOccasionId={state.lateOccasionId} />
          ) : null}
          {kind === "TRANSFER" ? <TransferFields {...committees} errors={errors} /> : null}
          <TextField
            id="request-reason"
            name="reason"
            multiline
            required
            maxLength={500}
            label={t("T-880")}
            help={t("T-1585")}
            error={errors.reason}
          />
          {kind === "EXCUSE" ? (
            <TextField
              id="excuse-evidence"
              name="evidence"
              type="text"
              maxLength={500}
              label={tList("T-2218")[2]}
              error={errors.evidence}
            />
          ) : null}
          {kind === "LEAVE" ? (
            <TextField
              id="leave-until"
              name="until"
              type="date"
              required
              className="flex max-w-sm flex-col gap-2"
              label={t("T-881")}
              help={t("T-1596")}
              error={errors.until}
            />
          ) : null}
          {kind === "RESIGNATION" ? (
            <ResignationFields policyNotice={policyNotice} errors={errors} />
          ) : null}
          <footer className="flex flex-wrap items-center gap-3 border-t border-borde pt-4">
            <button type="submit" className="boton-calido">
              {blocked ? t("T-1583") : t("T-893")}
            </button>
            <output className="sr-only">{blocked ? t("T-1583") : ""}</output>
          </footer>
        </fieldset>
      </ActionForm>
    </section>
  );
}

function RequestHeader({
  kind,
  title,
  explanation,
  closeHref,
  blocked,
}: {
  kind: RequestKind;
  title: string;
  explanation: string;
  closeHref: string;
  blocked: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <header className="flex flex-col gap-3">
      <Link
        href={closeHref}
        aria-disabled={blocked}
        onClick={(event) => {
          if (blocked) event.preventDefault();
        }}
        className="inline-flex min-h-11 items-center self-start text-sm font-semibold underline underline-offset-4"
      >
        {t("T-1582")}
      </Link>
      <h2 id="request-title" ref={headingRef} tabIndex={-1} className="text-2xl">
        {title}
      </h2>
      <p id="request-explanation" className="max-w-prose text-sm leading-relaxed">
        {explanation}
      </p>
      {kind === "EXCUSE" ? (
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-3590")}</p>
      ) : null}
    </header>
  );
}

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

export function RequestResult({ message }: { message: string }) {
  const ref = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <output
      ref={ref}
      tabIndex={-1}
      className="block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy"
    >
      {message}
    </output>
  );
}
