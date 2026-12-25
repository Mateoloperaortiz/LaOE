import { ASSEMBLY_KINDS } from "@/modules/participation";
import {
  COMPLIANCE_STATES,
  type CommitteeResult,
  type CriterionResult,
  type GroupStanding,
  type MandatoryView,
  mandatoryCounts,
  type PersonPermanence,
  WORK_GROUP_KINDS,
} from "@/modules/permanence";
import { Insignia, Progreso } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { hasProjection } from "./projection";

// Desglose de permanencia compartido por /app/permanencia y la pestaña Permanencia de la Persona 360.

type Names = ReadonlyMap<string, string>;

type Props = {
  result: PersonPermanence;
  closed: boolean;
  committeeNames: Names;
  personNames: Names;
  /** Cuando la tabla general no tiene criterios (T-678). */
  generalMissing: boolean;
  /** Voseo para la persona (Mi OE) o tercera persona (admin): solo cambia los textos de estado. */
  voice: "self" | "admin";
};

function pendingText(generalMissing: boolean, committeeMissing: boolean, committee: string) {
  if (!generalMissing) return t("T-679", { comité: committee });
  return committeeMissing ? t("T-5303") : t("T-678");
}

export function ProjectionPending({
  generalMissing,
  committeeMissing,
  committee,
}: {
  generalMissing: boolean;
  committeeMissing: boolean;
  committee: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-semibold text-titulo">{t("T-5302")}</p>
      <p className="text-sm text-tinta-suave">
        {pendingText(generalMissing, committeeMissing, committee)}
      </p>
    </div>
  );
}

const CONDITIONS = ["ACTIVE", "NEW", "PROBATION", "TRANSFER"] as const;
const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;
const MEMBER_STATUSES = ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const;
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function stateText(item: CommitteeResult, committee: string, closed: boolean): string {
  const values = { n: Math.round(item.remaining), umbral: item.threshold, comité: committee };
  if (closed) {
    if (item.finalState === "CUMPLE") return t("T-117", values);
    return item.finalState === "PRUEBA" ? t("T-118", values) : t("T-119", values);
  }
  if (item.total >= item.threshold) return t("T-681", values);
  if (item.state === "EN_CAMINO") return t("T-114", values);
  return item.state === "EN_RIESGO" ? t("T-115", values) : t("T-116", values);
}

type DetailOf<T extends CriterionResult["detail"]["type"]> = Extract<
  CriterionResult["detail"],
  { type: T }
>;

function CheckInDetail({
  detail,
  closed,
}: {
  detail: DetailOf<"CHECKIN_COUNT" | "CHECKIN_THRESHOLD">;
  closed: boolean;
}) {
  const { attended, upcoming } = detail;
  const next = upcoming[0];
  const pending = detail.opportunities ?? upcoming.length;
  return (
    <p>
      {detail.type === "CHECKIN_THRESHOLD"
        ? `${t("T-686", { n: attended, minimo: detail.minCount })} `
        : ""}
      {!closed && pending > 0 && next
        ? t("T-684", { n: attended, m: pending, fecha: formatDate(new Date(next.startsAt)) })
        : t("T-685", { n: attended })}
    </p>
  );
}

function CompositeDetail({
  detail,
  personNames,
}: {
  detail: DetailOf<"COMPOSITE">;
  personNames: Names;
}) {
  return (
    <div className="flex flex-col gap-1">
      {detail.eitherEvidence ? <p>{t("T-4859")}</p> : null}
      <p>{t("T-686", { n: detail.attended, minimo: detail.minCount })}</p>
      {detail.group ? (
        <GroupLine group={detail.group} personNames={personNames} />
      ) : (
        <p>{t("T-688")}</p>
      )}
    </div>
  );
}

function GroupsDetail({ groups, personNames }: { groups: GroupStanding[]; personNames: Names }) {
  if (groups.length === 0) {
    return <p>{t("T-688")}</p>;
  }
  return (
    <ul className="flex list-none flex-col gap-1 p-0">
      {groups.map((group) => (
        <li key={group.groupId}>
          <GroupLine group={group} personNames={personNames} />
        </li>
      ))}
    </ul>
  );
}

function CriterionDetailText({
  criterion,
  personNames,
  closed,
}: {
  criterion: CriterionResult;
  personNames: Names;
  closed: boolean;
}) {
  const { detail, weight: peso } = criterion;
  switch (detail.type) {
    case "CHECKIN_COUNT":
    case "CHECKIN_THRESHOLD":
      return <CheckInDetail detail={detail} closed={closed} />;
    case "CHECKIN_RATE": {
      const { attended, held, rate, future } = detail;
      return <p>{t("T-687", { n: attended, m: held, tasa: Math.round(rate * 100), k: future })}</p>;
    }
    case "GROUP_EVALUATED":
      return <GroupsDetail groups={detail.groups} personNames={personNames} />;
    case "COMPOSITE":
      return <CompositeDetail detail={detail} personNames={personNames} />;
    case "LEADER_SCORE":
      return (
        <div className="flex flex-col gap-1">
          <p>{detail.value === null ? t("T-691") : t("T-690", { valor: detail.value, peso })}</p>
          {detail.note ? <p className="text-tinta-suave italic">{detail.note}</p> : null}
        </div>
      );
    case "MANUAL":
      return (
        <p>
          {detail.credited === null ? t("T-693") : t("T-692", { valor: detail.credited, peso })}
        </p>
      );
  }
}

function GroupLine({ group, personNames }: { group: GroupStanding; personNames: Names }) {
  const { equivalentKind } = group;
  const evaluators = group.evaluatorIds.map((id) => personNames.get(id)).filter(Boolean);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>
        {t("T-689", {
          grupo: group.name,
          evaluacion: tLabels("T-750", EVALUATIONS)[group.evaluation] ?? "",
        })}
      </span>
      {equivalentKind ? (
        <span className="text-sm text-tinta-suave">
          {t("T-2617", {
            tipo: tLabels("T-725", WORK_GROUP_KINDS)[equivalentKind] ?? equivalentKind,
          })}
        </span>
      ) : null}
      {group.evaluation === "PENDING" ? (
        <span className="text-sm text-tinta-suave">
          {t("T-123", { evaluador: evaluators.join(", ") || "GH" })}
        </span>
      ) : null}
    </span>
  );
}

function BonusBreakdown({
  breakdown,
}: {
  breakdown: NonNullable<CriterionResult["bonusBreakdown"]>;
}) {
  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-borde pt-2 text-sm">
      <p className="text-tinta-suave">
        {t("T-4877", { n: decimal.format(breakdown.baseAchieved) })}
      </p>
      <ul className="flex list-none flex-col gap-2 p-0">
        {breakdown.grants.map((bonus) => (
          <li key={bonus.id}>
            <p className="font-semibold">
              {bonus.applied === bonus.value
                ? t("T-4876", { n: decimal.format(bonus.value) })
                : t("T-4878", {
                    n: decimal.format(bonus.value),
                    aplicado: decimal.format(bonus.applied),
                  })}
            </p>
            <p className="whitespace-pre-wrap break-words text-tinta-suave">{bonus.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CriteriaList({
  criteria,
  personNames,
  closed,
}: {
  criteria: CriterionResult[];
  personNames: Names;
  closed: boolean;
}) {
  return (
    <ul className="flex list-none flex-col gap-3 p-0">
      {criteria.map((criterion) => (
        <li
          key={criterion.ruleId}
          className="flex flex-col gap-1 rounded-xl border border-borde bg-fondo p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{criterion.label}</span>
            <span className="tabular-nums">
              {t("T-682", { logrado: criterion.achieved, peso: criterion.weight })}
              {!closed && criterion.remaining > 0 ? (
                <span className="ml-2 text-sm text-tinta-suave">
                  {t("T-683", { n: criterion.remaining })}
                </span>
              ) : null}
            </span>
          </div>
          <Progreso valor={criterion.achieved} maximo={criterion.weight} nombre={criterion.label} />
          <div className="text-sm">
            <CriterionDetailText criterion={criterion} personNames={personNames} closed={closed} />
          </div>
          {criterion.bonusBreakdown ? (
            <BonusBreakdown breakdown={criterion.bonusBreakdown} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function InductionStatus({ induction }: { induction: MandatoryView["induction"] }) {
  const [title, , done, pending, missed] = tList("T-2318");
  const settled = induction.attended || induction.excused;
  const open = induction.pending ? pending : missed;
  return (
    <p className="text-sm">
      <Insignia fondo={settled ? "sky" : "naranja"}>
        {title} · {settled ? done : open}
      </Insignia>
    </p>
  );
}

function Obligatorias({ mandatory, closed }: { mandatory: MandatoryView; closed: boolean }) {
  const kinds = tLabels("T-546", ASSEMBLY_KINDS);
  const assemblyLabel = (kind: MandatoryView["missing"][number]) => kinds[kind] ?? kind;
  const { attended, total } = mandatoryCounts(mandatory);
  const unscheduled = mandatory.missing.filter(
    (kind) =>
      !mandatory.lost.includes(kind) &&
      !mandatory.upcoming.some((item) => item.assemblyKind === kind),
  );
  const next = mandatory.upcoming[0];
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-borde bg-fondo p-3">
      <p className="font-semibold">{t("T-124", { n: attended, total })}</p>
      {mandatory.excused.map((kind) => (
        <p key={`excused-${kind}`} className="text-sm">
          {t("T-5304", { asamblea: assemblyLabel(kind) })}
        </p>
      ))}
      {closed
        ? null
        : unscheduled.map((kind) => (
            <p key={kind} className="text-sm text-tinta-suave">
              {t("T-5305", { asamblea: assemblyLabel(kind) })}
            </p>
          ))}
      {mandatory.lost.map((kind) => (
        <p key={kind} className="text-sm">
          <Insignia fondo="naranja">{t("T-694", { asamblea: assemblyLabel(kind) })}</Insignia>
        </p>
      ))}
      {next ? (
        <p className="text-sm text-tinta-suave">
          {t("T-695", { asamblea: next.title, fecha: formatDate(new Date(next.startsAt)) })}
        </p>
      ) : null}
      {mandatory.induction.required ? <InductionStatus induction={mandatory.induction} /> : null}
    </div>
  );
}

function ProjectedCommittee({
  result,
  item,
  committee,
  closed,
}: {
  result: PersonPermanence;
  item: CommitteeResult;
  committee: string;
  closed: boolean;
}) {
  const { total, threshold: umbral } = item;
  const n = Math.round(total);
  return (
    <>
      <div>
        <Insignia fondo={total >= umbral || item.state === "EN_CAMINO" ? "azul" : "naranja"}>
          {tLabels("T-791", COMPLIANCE_STATES)[item.state] ?? item.state}
        </Insignia>
      </div>
      <h3 className="text-display-md">{t("T-113", { comité: committee, n })}</h3>
      <p className="text-sm">
        {t("T-704", { umbral })} ·{" "}
        {t("T-705", { g: result.generalTotal, comité: committee, c: item.committeeTotal })}
      </p>
      <Progreso
        valor={total}
        maximo={Math.max(umbral, result.generalMax + item.committeeMax, 1)}
        umbral={umbral}
        nombre={committee}
        etiqueta={t("T-706", { n, umbral })}
      />
      <p>{stateText(item, committee, closed)}</p>
    </>
  );
}

function UnprojectedCommittee({
  result,
  item,
  committee,
}: {
  result: PersonPermanence;
  item: CommitteeResult;
  committee: string;
}) {
  return (
    <>
      <h3 className="text-xl font-semibold text-titulo">{committee}</h3>
      <ProjectionPending
        generalMissing={!result.general.length}
        committeeMissing={!item.criteria.length}
        committee={committee}
      />
      <p className="text-sm">{t("T-704", { umbral: item.threshold })}</p>
    </>
  );
}

export function Desglose({
  result,
  closed,
  committeeNames,
  personNames,
  generalMissing,
  voice,
}: Props) {
  if (!result.evaluated) {
    const estado = tLabels("T-381", MEMBER_STATUSES)[result.status] ?? result.status;
    return (
      <p className="text-tinta-suave">
        {voice === "self" ? t("T-680", { estado }) : t("T-830", { estado })}
      </p>
    );
  }
  const committees = result.results.map((item) => ({
    item,
    committee: committeeNames.get(item.committeeId) ?? item.committeeId,
  }));
  return (
    <div className="flex flex-col gap-8">
      <div className={committees.length > 1 ? "grid gap-4 md:grid-cols-2" : "grid gap-4"}>
        {committees.map(({ item, committee }) => (
          <section
            key={item.committeeId}
            aria-label={committee}
            className="flex flex-col gap-3 rounded-2xl border border-borde bg-fondo p-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Insignia fondo={item.condition === "ACTIVE" ? "sky" : "amarillo"}>
                {tLabels("T-792", CONDITIONS)[item.condition] ?? item.condition}
              </Insignia>
            </div>
            {hasProjection(result, item, closed) ? (
              <ProjectedCommittee
                result={result}
                item={item}
                committee={committee}
                closed={closed}
              />
            ) : (
              <UnprojectedCommittee result={result} item={item} committee={committee} />
            )}
          </section>
        ))}
      </div>

      <section aria-labelledby="tabla-general" className="flex flex-col gap-3">
        <h3 id="tabla-general" className="text-display-md">
          {t("T-120")}
        </h3>
        {generalMissing ? null : (
          <CriteriaList criteria={result.general} personNames={personNames} closed={closed} />
        )}
        {generalMissing && (closed || committees.length === 0) ? (
          <p className="text-tinta-suave">{t("T-678")}</p>
        ) : null}
        <Obligatorias mandatory={result.mandatory} closed={closed} />
      </section>

      {committees
        .filter(({ item }) => closed || item.criteria.length > 0)
        .map(({ item, committee }) => (
          <section
            key={item.committeeId}
            aria-label={t("T-121", { comité: committee })}
            className="flex flex-col gap-3"
          >
            <h3 className="text-display-md">{t("T-121", { comité: committee })}</h3>
            {item.criteria.length === 0 ? (
              <p className="text-tinta-suave">{t("T-679", { comité: committee })}</p>
            ) : (
              <CriteriaList criteria={item.criteria} personNames={personNames} closed={closed} />
            )}
          </section>
        ))}
    </div>
  );
}
