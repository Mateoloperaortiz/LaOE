import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { RecordLink } from "@/app/admin/_kit/RecordLink";
import { listEditionFollowUps } from "@/modules/permanence";
import { tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";

// El seguimiento de los macroeventos (ADR-197): cada edición del último año y del próximo, con
// cuántos empalmes de su mesa van y si su seguimiento se cerró. Lo leen la Presidencia y el CAP.

const [heading, intro, edition, handovers, status, open, closed, empty] = tList("T-5135");
export const metadata: Metadata = { title: heading };

export default async function Page() {
  const roles = await requireAdminAreaRoles("/admin/cap/ediciones");
  if (!roles.readsCapLog) redirect("/admin");
  const rows = await listEditionFollowUps();
  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={heading} description={intro} />
      <p className="text-sm">
        <Link href="/admin/cap">{tList("T-5130")[6]}</Link>
      </p>
      <WorkTable
        caption={heading}
        columns={[
          { key: "edicion", label: edition },
          { key: "empalmes", label: handovers },
          { key: "estado", label: status },
        ]}
        rows={rows.map((row) => ({
          id: row.id,
          cells: {
            edicion: (
              <span className="flex flex-col">
                <RecordLink href={`/admin/cap/ediciones/${row.id}`}>{row.label}</RecordLink>
                <span className="text-sm text-tinta-secundaria">{formatDate(row.startsAt)}</span>
              </span>
            ),
            empalmes: `${row.delivered}/${row.total}`,
            estado: (
              <Badge tone={row.closedAt ? "success" : "neutral"}>
                {row.closedAt ? closed : open}
              </Badge>
            ),
          },
        }))}
        empty={<EmptyState title={empty} />}
      />
    </div>
  );
}
