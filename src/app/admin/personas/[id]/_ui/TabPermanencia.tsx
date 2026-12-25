import { PanelForm } from "@/app/admin/_kit/PanelForm";
import { personNames } from "@/app/admin/_kit/person-names";
import { TermFilter } from "@/app/admin/_kit/terms";
import { listCommitteesByIds } from "@/modules/people";
import {
  getPersonPermanence,
  listManualCredits,
  listPersonDecisions,
  loadRules,
  resultEvaluatorIds,
} from "@/modules/permanence";
import { Desglose } from "@/modules/permanence/components/Desglose";
import type { TermRow } from "@/modules/terms";
import { Bloque } from "@/shared/admin-kit/AdminFields";
import type { FilterOption } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { SelectField, TextAreaField, TextField } from "../../../_kit/fields";
import { grantCreditAction } from "../actions";
import { personHref } from "./person";

const DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE", "EXIT_OE"] as const;

type Props = {
  personId: string;
  termId: string | null;
  terms: ReadonlyArray<Pick<TermRow, "id" | "code">>;
  accion: string;
  error: string;
};

/**
 * El mismo desglose que ve la persona (ADR-036), en vivo mientras el término está abierto, con los
 * créditos manuales de GH y las decisiones confirmadas del cierre.
 */
export async function TabPermanencia({ personId, termId, terms, accion, error }: Props) {
  if (!termId) {
    return <p className="text-tinta-suave">{t("T-548")}</p>;
  }
  const view = await getPersonPermanence(personId, termId);
  if (!view) {
    return <p className="text-tinta-suave">{t("T-548")}</p>;
  }
  const committeeIds = view.result.results.map((item) => item.committeeId);
  const [committees, evaluators, credits, rules, decisions] = await Promise.all([
    listCommitteesByIds(committeeIds),
    personNames(resultEvaluatorIds(view.result)),
    listManualCredits(termId, personId),
    loadRules(termId),
    listPersonDecisions(personId, termId, view),
  ]);
  const manualRules = rules.filter(
    (rule) =>
      rule.computation === "MANUAL" &&
      (rule.committeeId === null || committeeIds.includes(rule.committeeId)),
  );
  const committeeNames = new Map(committees.map((item) => [item.id, item.name]));
  const closed = view.term.permanenceClosedAt !== null;
  return (
    <div className="flex flex-col gap-6">
      <TermFilter
        action={`/admin/personas/${personId}`}
        label={tList("T-570")[0]}
        name="semestre"
        term={{ id: termId }}
        terms={terms}
        className="self-end"
      >
        <input type="hidden" name="pestana" value="permanencia" />
      </TermFilter>
      <Bloque titulo={tList("T-829")[0]}>
        <Desglose
          result={view.result}
          closed={closed}
          committeeNames={committeeNames}
          personNames={evaluators}
          generalMissing={view.result.evaluated && view.result.general.length === 0}
          voice="admin"
        />
        <p className="text-sm text-tinta-suave">
          {t("T-796", { fecha: formatDateTime(view.computedAt) })}
        </p>
      </Bloque>
      <Decisions decisions={decisions} />
      <Credits personId={personId} credits={credits} canGrant={!closed && manualRules.length > 0} />
      {accion === "credito" && !closed ? (
        <CreditPanel
          personId={personId}
          error={error}
          rules={manualRules.map((rule) => ({
            value: rule.id,
            label: `${rule.committeeId ? `${committeeNames.get(rule.committeeId) ?? ""} · ` : ""}${rule.label} · ${rule.weight}`,
          }))}
        />
      ) : null}
    </div>
  );
}

function Decisions({ decisions }: { decisions: Awaited<ReturnType<typeof listPersonDecisions>> }) {
  if (decisions.length === 0) return null;
  const labels: Readonly<Record<string, string>> = tLabels("T-802", DECISIONS);
  const reasons = tList("T-801");
  return (
    <Bloque titulo={tList("T-829")[2]}>
      <ul className="flex list-none flex-col gap-2 p-0">
        {decisions.map((decision) => (
          <li key={decision.committeeId ?? "persona"} className="text-sm">
            {decision.committeeName ? (
              <span className="font-semibold">{decision.committeeName} · </span>
            ) : null}
            {t("T-831", {
              decisión: labels[decision.decision] ?? decision.decision,
              motivo: decision.reason || reasons[decision.proposalReason],
              quien: decision.decidedByName,
              fecha: formatDateTime(decision.decidedAt),
            })}
          </li>
        ))}
      </ul>
    </Bloque>
  );
}

function Credits({
  personId,
  credits,
  canGrant,
}: {
  personId: string;
  credits: Awaited<ReturnType<typeof listManualCredits>>;
  canGrant: boolean;
}) {
  return (
    <Bloque titulo={tList("T-829")[3]}>
      {credits.length === 0 ? (
        <p className="text-tinta-suave">{t("T-693")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {credits.map((credit) => (
            <li key={credit.ruleId} className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="font-semibold">{credit.label}</span>
              <span className="tabular-nums">
                {credit.value} / {credit.weight} · {credit.reason}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canGrant ? (
        <Link
          href={personHref(personId, "permanencia", { accion: "credito" })}
          className="boton-secundario self-start"
        >
          {tList("T-785")[1]}
        </Link>
      ) : null}
    </Bloque>
  );
}

function CreditPanel({
  personId,
  error,
  rules,
}: {
  personId: string;
  error: string;
  rules: FilterOption[];
}) {
  const [titulo, reconocer] = tList("T-785");
  const [criterio, valor, motivo] = tList("T-786");
  return (
    <PanelForm
      title={titulo}
      closeHref={personHref(personId, "permanencia")}
      action={grantCreditAction}
      hidden={{ personId }}
      submit={reconocer}
      warm
      intro={<ErrorNotice>{error}</ErrorNotice>}
    >
      <SelectField id="campo-ruleId" label={criterio} name="ruleId" required options={rules} />
      <TextField
        id="campo-value"
        label={valor}
        name="value"
        type="number"
        step="0.5"
        min="0"
        required
      />
      <TextAreaField id="campo-reason" label={motivo} name="reason" rows={3} required />
    </PanelForm>
  );
}
