import type { ClosingPersonRow } from "@/modules/permanence";
import type { TermRow } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { LabeledControl } from "../../../_kit/fields";
import { PanelForm } from "../../../_kit/PanelForm";
import { applyAction, confirmAction, confirmAllAction } from "../actions";
import { type Decision, decisionLabel } from "./decisions";
import type { ClosingSummary } from "./Summary";

const COMMITTEE_DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE"] as const;
const PERSON_DECISIONS = ["CONTINUES", "EXIT_OE"] as const;

const controlClass = "w-full rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-tinta";

function DecisionSelect({
  id,
  name,
  subject,
  decisions,
  value,
}: {
  id: string;
  name: string;
  /** Sobre quién se decide: un comité o la persona. */
  subject: string;
  decisions: readonly Decision[];
  value: Decision;
}) {
  return (
    <LabeledControl
      id={id}
      label={
        <>
          {tList("T-804")[0]} · {subject}
        </>
      }
    >
      <select id={id} name={name} defaultValue={value} className={controlClass}>
        {decisions.map((kind) => (
          <option key={kind} value={kind}>
            {decisionLabel(kind)}
          </option>
        ))}
      </select>
    </LabeledControl>
  );
}

/** Cambiar lo propuesto para una persona; el dominio exige el motivo. */
function ChangePanel({
  row,
  fields,
  closeHref,
}: {
  row: ClosingPersonRow;
  fields: Record<string, string>;
  closeHref: string;
}) {
  const [confirm, change] = tList("T-803");
  return (
    <PanelForm
      title={`${change} · ${row.name}`}
      action={confirmAction}
      hidden={{ ...fields, personId: row.personId, cambiar: "1" }}
      closeHref={closeHref}
      submit={confirm}
      warm
    >
      {row.committees.map((committee) => (
        <DecisionSelect
          key={committee.committeeId}
          id={`comite-${committee.committeeId}`}
          name={`comite:${committee.committeeId}`}
          subject={committee.committeeName}
          decisions={COMMITTEE_DECISIONS}
          value={committee.decision?.decision ?? committee.proposed}
        />
      ))}
      <DecisionSelect
        id="persona"
        name="persona"
        subject={row.name}
        decisions={PERSON_DECISIONS}
        value={row.effective}
      />
      <LabeledControl id="reason" label={tList("T-804")[1]}>
        <textarea
          id="reason"
          name="reason"
          rows={3}
          defaultValue={row.personDecision?.reason ?? ""}
          className={controlClass}
        />
        <p className="text-xs text-tinta-suave">{t("T-805")}</p>
      </LabeledControl>
    </PanelForm>
  );
}

type TermPanelProps = { term: TermRow; summary: ClosingSummary; closeHref: string };

function ConfirmAllPanel({ term, summary, closeHref }: TermPanelProps) {
  const label = tList("T-803")[2];
  return (
    <PanelForm
      title={label}
      action={confirmAllAction}
      hidden={{ termId: term.id }}
      closeHref={closeHref}
      submit={label}
      warm
    >
      <p>{t("T-807", { n: summary.undecided })}</p>
    </PanelForm>
  );
}

function ApplyPanel({ term, summary, closeHref }: TermPanelProps) {
  const label = tList("T-803")[3];
  return (
    <PanelForm
      title={label}
      action={applyAction}
      hidden={{ termId: term.id }}
      closeHref={closeHref}
      submit={label}
      disabled={summary.undecided > 0}
      warm
    >
      <p>
        {t("T-809", {
          término: term.code,
          salen: summary.exitOe,
          comites: summary.exitCommittee,
          prueba: summary.probation,
        })}
      </p>
      {summary.undecided > 0 ? (
        <p className="font-semibold text-oe-orange">{t("T-807", { n: summary.undecided })}</p>
      ) : null}
      {summary.pendingEvaluations > 0 ? (
        <p>{t("T-813", { n: summary.pendingEvaluations })}</p>
      ) : null}
    </PanelForm>
  );
}

/** El panel que la dirección pide: cambiar lo de una persona, confirmar en bloque o aplicar. */
export function ClosingPanels({
  action,
  editing,
  fields,
  term,
  summary,
  links,
}: Omit<TermPanelProps, "closeHref"> & {
  action: string;
  editing: ClosingPersonRow | undefined;
  fields: Record<string, string>;
  /** A dónde vuelve cada panel: la lista con su filtro, o el cierre completo. */
  links: { list: string; base: string };
}) {
  return (
    <>
      {editing ? <ChangePanel row={editing} fields={fields} closeHref={links.list} /> : null}
      {action === "bloque" ? (
        <ConfirmAllPanel term={term} summary={summary} closeHref={links.base} />
      ) : null}
      {action === "aplicar" ? (
        <ApplyPanel term={term} summary={summary} closeHref={links.base} />
      ) : null}
    </>
  );
}
