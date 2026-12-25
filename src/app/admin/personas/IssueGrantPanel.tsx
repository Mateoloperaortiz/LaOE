"use client";

import { useState } from "react";
import { t } from "@/shared/copy/client";
import { APP_TIME_ZONE } from "@/shared/lib/dates-pure";
import { ActionForm } from "@/shared/ui/ActionForm";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";
import { issueGrantAction } from "./acceso-actions";
import { type IssueGrantState, initialIssueGrantState, issueGrantRejected } from "./acceso-state";

function IssuedGrant({ state }: { state: IssueGrantState }) {
  const [copied, setCopied] = useState(false);
  const { url } = state;
  if (!url) {
    return null;
  }
  const expiresAt = state.expiresAt
    ? new Intl.DateTimeFormat("es-CO", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: APP_TIME_ZONE,
      }).format(new Date(state.expiresAt))
    : "";
  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-titulo p-4">
      <p className="font-semibold">{t("T-2122", { hora: expiresAt })}</p>
      {state.qrSvg ? (
        <div
          className="mx-auto w-full max-w-[15rem] [&>svg]:h-auto [&>svg]:w-full"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generado en servidor por `qrcode`, sin datos externos
          dangerouslySetInnerHTML={{ __html: state.qrSvg }}
        />
      ) : null}
      <code className="break-all rounded-lg bg-fondo-suave px-3 py-2 text-sm">{url}</code>
      <button
        type="button"
        className="boton-secundario self-start text-sm"
        onClick={() => {
          navigator.clipboard?.writeText(url).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {t(copied ? "T-2125" : "T-2124")}
      </button>
      <p className="text-sm text-tinta-suave">{t("T-2123")}</p>
    </div>
  );
}

// Emisión del enlace de acceso (ADR-051): el enlace vive solo en el estado de este formulario.
export function IssueGrantPanel({ personId, returnTo }: { personId: string; returnTo: string }) {
  const [state, action, pending] = useGuardedActionState(
    issueGrantAction,
    initialIssueGrantState,
    issueGrantRejected,
  );
  const kind = state.kind ?? "ACTIVATION";

  return (
    <div className="flex flex-col gap-4">
      <ActionForm action={action} className="flex flex-wrap items-end gap-3">
        <HiddenFields values={{ personId, returnTo }} />
        <div className="flex flex-col gap-2">
          <label htmlFor={`kind-${personId}`} className="eyebrow">
            {t("T-2119")}
          </label>
          {/* Un `<select>` no sigue a su `defaultValue` cuando React reinicia el formulario: la
              `key` lo remonta con el tipo que quedó elegido (ADR-118). */}
          <select
            key={kind}
            id={`kind-${personId}`}
            name="kind"
            defaultValue={kind}
            className="rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-tinta"
          >
            <option value="ACTIVATION">{t("T-2120")}</option>
            <option value="RECOVERY">{t("T-2121")}</option>
          </select>
        </div>
        <button type="submit" disabled={pending} className="boton-secundario disabled:opacity-60">
          {t("T-2119")}
        </button>
      </ActionForm>
      {state.error ? (
        <p
          role="alert"
          className="rounded-lg bg-oe-orange px-3 py-2 text-sm font-semibold text-oe-navy"
        >
          {state.error}
        </p>
      ) : null}
      <IssuedGrant state={state} />
    </div>
  );
}
