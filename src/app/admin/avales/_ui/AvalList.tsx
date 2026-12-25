import { withQuery } from "@/app/_lib/search";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";
import { RiesgoBadge } from "../../_kit/aval";
import { AVAL_KINDS, avalParam } from "./kinds";
import type { AvalRow } from "./rows";

const TONE = { PENDING: "aviso", APPROVED: "exito", REJECTED: "error", RETURNED: "info" } as const;

export function StatusBadge({ status, label }: { status: AvalRow["status"]; label: string }) {
  return (
    <Badge tone={TONE[status]} className="whitespace-nowrap">
      {label}
    </Badge>
  );
}

export function AvalList({
  caption,
  rows,
  isSelected,
}: {
  caption: string;
  rows: AvalRow[];
  isSelected: (row: AvalRow) => boolean;
}) {
  const kinds = tLabels("T-5084", AVAL_KINDS);
  const [subject, kind, , date, status, risk] = tList("T-5101");
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2 className="admin-group-title">
        {caption}
        <span>{rows.length}</span>
      </h2>
      <WorkTable
        className="admin-approval-list"
        caption={caption}
        columns={[
          { key: "que", label: subject },
          { key: "tipo", label: kind },
          { key: "comite", label: t("T-6040") },
          { key: "fecha", label: date },
          { key: "estado", label: status },
          { key: "riesgo", label: risk },
        ]}
        rows={rows.map((row) => ({
          id: `${row.kind}-${row.id}`,
          current: isSelected(row),
          cells: {
            que: (
              <Link
                href={withQuery("/admin/avales", { [avalParam(row.kind)]: row.id })}
                scroll={false}
                className="admin-approval-link font-semibold text-enlace underline-offset-4 hover:underline"
              >
                {row.title}
              </Link>
            ),
            tipo: kinds[row.kind],
            comite: row.committee,
            fecha: formatDay(row.date),
            estado: <StatusBadge status={row.status} label={row.statusLabel} />,
            riesgo: row.risk === undefined ? "—" : <RiesgoBadge level={row.risk} />,
          },
        }))}
        empty={<EmptyState title={tList("T-5086")[5]} />}
      />
    </div>
  );
}
