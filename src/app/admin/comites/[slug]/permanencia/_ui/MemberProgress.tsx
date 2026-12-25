import { complianceTone, conditionLabel } from "@/app/admin/permanencia/_ui/compliance";
import { HeadCells } from "@/app/admin/permanencia/_ui/HeadCells";
import type { RosterMember } from "@/modules/people";
import { COMPLIANCE_STATES, type CommitteeResult } from "@/modules/permanence";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";

/** Cómo va cada miembro según su último snapshot; `results` trae el de este comité por persona. */
export function MemberProgress({
  members,
  results,
}: {
  members: RosterMember[];
  results: ReadonlyMap<string, CommitteeResult | undefined>;
}) {
  const title = tList("T-819")[3];
  return (
    <section aria-labelledby="progreso" className="flex flex-col gap-3">
      <h2 id="progreso" className="text-display-md">
        {title}
      </h2>
      <AdminTableRegion label={title} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left">
              <HeadCells columns={tList("T-820")} />
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.personId} className="border-borde border-t">
                <td className="py-2 pr-3 font-semibold">{member.fullName}</td>
                <ResultCells result={results.get(member.personId)} />
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTableRegion>
    </section>
  );
}

function ResultCells({ result }: { result: CommitteeResult | undefined }) {
  if (!result) {
    return (
      <>
        <td className="py-2 pr-3" />
        <td className="py-2 pr-3 tabular-nums">—</td>
        <td className="py-2 pr-3 tabular-nums">{t("T-797")}</td>
        <td className="py-2 pr-3" />
      </>
    );
  }
  const stateLabels: Readonly<Record<string, string>> = tLabels("T-791", COMPLIANCE_STATES);
  const meetings = result.criteria
    .map((criterion) => criterion.detail)
    .find((detail) => detail.type === "CHECKIN_RATE");
  return (
    <>
      <td className="py-2 pr-3">{conditionLabel(result.condition)}</td>
      <td className="py-2 pr-3 tabular-nums">
        {meetings ? `${meetings.attended} / ${meetings.held}` : "—"}
      </td>
      <td className="py-2 pr-3 tabular-nums">
        {`${Math.round(result.total)} / ${result.threshold}`}
      </td>
      <td className="py-2 pr-3">
        <Insignia fondo={complianceTone(result.state)}>{stateLabels[result.state] ?? ""}</Insignia>
      </td>
    </>
  );
}
