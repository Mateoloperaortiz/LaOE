import { asksForEvaluation, isUrgentNotice, noticeKey, noticeText } from "@/app/_lib/notices";
import type { MemberHome } from "@/app/_reads/member-home";
import { ProjectionPending } from "@/modules/permanence/components/PermanenceBreakdown";
import { hasProjection, visibleNotices } from "@/modules/permanence/components/projection";
import { TeamParticipations } from "@/modules/permanence/components/TeamParticipations";
import { ProgressBar } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { Block, SURFACE } from "./Block";

type View = NonNullable<MemberHome["permanence"]>;

export function Permanence({ home, personId }: { home: MemberHome; personId: string }) {
  const { mine, permanence, teams, committeeNames } = home;
  if (!home.showPermanence || !permanence) return null;
  return (
    <Block
      id="permanencia"
      title={t("T-110")}
      link={{ href: "/app/permanencia", label: t("T-699") }}
    >
      {mine.term && teams?.size ? (
        <TeamParticipations items={teams.get(personId) ?? []} term={mine.term.code} />
      ) : null}
      {visibleNotices(permanence).map((notice) => (
        <Banner key={noticeKey(notice)} tone={isUrgentNotice(notice) ? "warning" : "info"}>
          {noticeText(notice, committeeNames)}{" "}
          {asksForEvaluation(notice) ? (
            <Link href="/admin/permanencia/evaluaciones" className="underline">
              {t("T-700")}
            </Link>
          ) : null}
        </Banner>
      ))}
      <ul className={`flex list-none flex-col gap-4 p-4 ${SURFACE}`}>
        {permanence.result.results.map((item) => (
          <CommitteeProgress
            key={item.committeeId}
            view={permanence}
            result={item}
            committee={committeeNames.get(item.committeeId) ?? ""}
          />
        ))}
      </ul>
    </Block>
  );
}

function CommitteeProgress({
  view,
  result,
  committee,
}: {
  view: View;
  result: View["result"]["results"][number];
  committee: string;
}) {
  if (!hasProjection(view.result, result, !view.live)) {
    return (
      <li className="flex flex-col gap-1">
        <span className="text-sm text-tinta-secundaria">{committee}</span>
        <ProjectionPending
          generalMissing={!view.result.general.length}
          committeeMissing={!result.criteria.length}
          committee={committee}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-col gap-2">
      <span className="font-semibold text-titulo">
        {t("T-064", { comité: committee, n: Math.round(result.total), umbral: result.threshold })}
      </span>
      <ProgressBar
        value={result.total}
        maximum={Math.max(result.threshold, view.result.generalMax + result.committeeMax, 1)}
        threshold={result.threshold}
        name={committee}
        valueText={t("T-706", { n: Math.round(result.total), umbral: result.threshold })}
      />
    </li>
  );
}
