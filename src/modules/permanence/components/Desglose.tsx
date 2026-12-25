import { ASSEMBLY_KINDS } from "@/modules/participation";
import {
  COMPLIANCE_STATES,
  type CommitteeResult,
  type CriterionResult,
  type GroupStanding,
  type MandatoryView,
  mandatoryCounts,
  type PersonPermanence,
} from "@/modules/permanence";
import { Insignia, ProgressBar } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { groupTexts, progressText, stateText } from "./criterion-text";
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
const MEMBER_STATUSES = ["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"] as const;
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function CompositeDetail({
  detail,
  personNames,
}: {
  detail: Extract<CriterionResult["detail"], { type: "COMPOSITE" }>;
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
  const { detail, weight } = criterion;
  switch (detail.type) {
    case "GROUP_EVALUATED":
      return <GroupsDetail groups={detail.groups} personNames={personNames} />;
    case "COMPOSITE":
      return <CompositeDetail detail={detail} personNames={personNames} />;
    case "CHECKIN_THRESHOLD":
      return (
        <p>
          {`${t("T-686", { n: detail.attended, minimo: detail.minCount })} `}
          {progressText(detail, weight, closed)}
        </p>
      );
    case "LEADER_SCORE":
      return (
        <div className="flex flex-col gap-1">
          <p>{progressText(detail, weight, closed)}</p>
          {detail.note ? <p className="text-tinta-suave italic">{detail.note}</p> : null}
        </div>
      );
    default:
      return <p>{progressText(detail, weight, closed)}</p>;
  }
}

function GroupLine({ group, personNames }: { group: GroupStanding; personNames: Names }) {
  const [standing, ...notes] = groupTexts(group, personNames);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{standing}</span>
      {notes.map((note) => (
        <span key={note} className="text-sm text-tinta-suave">
          {note}
        </span>
      ))}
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
          <ProgressBar
            value={criterion.achieved}
            maximum={criterion.weight}
            name={criterion.label}
          />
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
      <Insignia background={settled ? "sky" : "naranja"}>
        {title} · {settled ? done : open}
      </Insignia>
    </p>
  );
}

function MandatoryAttendance({ mandatory, closed }: { mandatory: MandatoryView; closed: boolean }) {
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
          <Insignia background="naranja">{t("T-694", { asamblea: assemblyLabel(kind) })}</Insignia>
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
  const { total, threshold } = item;
  const n = Math.round(total);
  return (
    <>
      <div>
        <Insignia
          background={total >= threshold || item.state === "EN_CAMINO" ? "azul" : "naranja"}
        >
          {tLabels("T-791", COMPLIANCE_STATES)[item.state] ?? item.state}
        </Insignia>
      </div>
      <h3 className="text-display-md">{t("T-113", { comité: committee, n })}</h3>
      <p className="text-sm">
        {t("T-704", { umbral: threshold })} ·{" "}
        {t("T-705", { g: result.generalTotal, comité: committee, c: item.committeeTotal })}
      </p>
      <ProgressBar
        value={total}
        maximum={Math.max(threshold, result.generalMax + item.committeeMax, 1)}
        threshold={threshold}
        name={committee}
        valueText={t("T-706", { n, umbral: threshold })}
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

export function PermanenceBreakdown({
  result,
  closed,
  committeeNames,
  personNames,
  generalMissing,
  voice,
}: Props) {
  if (!result.evaluated) {
    const statusLabel = tLabels("T-381", MEMBER_STATUSES)[result.status] ?? result.status;
    return (
      <p className="text-tinta-suave">
        {voice === "self"
          ? t("T-680", { estado: statusLabel })
          : t("T-830", { estado: statusLabel })}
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
              <Insignia background={item.condition === "ACTIVE" ? "sky" : "amarillo"}>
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
        <MandatoryAttendance mandatory={result.mandatory} closed={closed} />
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
