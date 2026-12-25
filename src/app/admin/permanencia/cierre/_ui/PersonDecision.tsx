import type { ReactNode } from "react";
import { conditionLabel } from "@/app/admin/permanencia/_ui/compliance";
import { type ClosingPersonRow, COMPLIANCE_STATES } from "@/modules/permanence";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { RecordButton } from "../../../_kit/RecordForm";
import { confirmAction } from "../actions";
import { decisionLabel } from "./decisions";

/** La propuesta de una persona, por comité y para la OE, con lo que GH ya confirmó. */
export function PersonDecision({
  row,
  children,
}: {
  row: ClosingPersonRow;
  /** Los botones, mientras el cierre se pueda tocar. */
  children: ReactNode;
}) {
  const reasonLabels = tList("T-801");
  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/personas/${row.personId}?pestana=permanencia`}
            className="font-semibold underline"
          >
            {row.name}
          </Link>
          {row.isNew ? <Insignia background="sky">{conditionLabel("NEW")}</Insignia> : null}
          {row.probation ? (
            <Insignia background="amarillo">{conditionLabel("PROBATION")}</Insignia>
          ) : null}
          {row.pendingEvaluations > 0 ? (
            <Insignia background="paper">
              {tList("T-800")[6]}: {row.pendingEvaluations}
            </Insignia>
          ) : null}
        </div>
        <Insignia
          background={row.effective === "EXIT_OE" ? "naranja" : "sky"}
          className="normal-case"
        >
          {decisionLabel(row.effective)}
        </Insignia>
      </div>
      <CommitteeDecisions committees={row.committees} />
      <p className="text-sm text-tinta-suave">
        {t("T-164", {
          estado: decisionLabel(row.personProposed),
          detalle: reasonLabels[row.personReason],
        })}
      </p>
      {row.personDecision ? (
        <p className="text-sm">
          {t("T-817", {
            quien: row.decidedByName,
            fecha: formatDateTime(row.personDecision.decidedAt),
          })}
          {row.personDecision.reason ? ` · ${row.personDecision.reason}` : ""}
        </p>
      ) : null}
      {row.drifted ? (
        <p className="text-sm font-semibold text-oe-orange">
          {t("T-806", { propuesta: decisionLabel(row.personProposed) })}
        </p>
      ) : null}
      {children}
    </li>
  );
}

function CommitteeDecisions({ committees }: { committees: ClosingPersonRow["committees"] }) {
  const stateLabels = tLabels("T-791", COMPLIANCE_STATES);
  return (
    <ul className="flex list-none flex-col gap-1 p-0 text-sm">
      {committees.map((committee) => (
        <li
          key={committee.committeeId}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <span className="font-semibold">{committee.committeeName}</span>{" "}
            <span className="tabular-nums text-tinta-suave">
              {committee.total} / {committee.threshold}
            </span>{" "}
            <span className="text-tinta-suave">{stateLabels[committee.finalState] ?? ""}</span>
          </span>
          <span className="font-semibold">
            {decisionLabel(committee.decision?.decision ?? committee.proposed)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Confirmar lo propuesto tal cual o abrir el panel para cambiarlo. */
export function DecisionButtons({
  row,
  fields,
  changeHref,
}: {
  row: ClosingPersonRow;
  fields: Record<string, string>;
  changeHref: string;
}) {
  const [confirm, change] = tList("T-803");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {row.decided ? null : (
        <RecordButton
          action={confirmAction}
          hidden={{ ...fields, personId: row.personId, persona: row.personProposed }}
          className="boton-calido min-h-9 px-4 py-1 text-sm"
        >
          {confirm}
        </RecordButton>
      )}
      <Link href={changeHref} className="boton-secundario min-h-9 px-4 py-1 text-sm">
        {change}
      </Link>
    </div>
  );
}
