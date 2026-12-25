import type { EventApprovalDetail, RiskLevel } from "@/modules/finance";
import { eventApprovalStatusLabel, riskLevelLabel } from "@/modules/finance";
import { Insignia } from "@/shared/brand";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";

// Piezas de los avales que comparten la Operación y Mi OE (ADR-197).

/** El estado de cualquier aval en `Badge`. */
export const APPROVAL_TONE = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "error",
  RETURNED: "info",
} as const;

const APPROVAL_FILL = {
  PENDING: "paper",
  APPROVED: "azul",
  REJECTED: "naranja",
  RETURNED: "paper",
} as const;

/** El estado de un aval de evento en `Insignia`, que lleva otros colores que `APPROVAL_TONE`. */
export function EventApprovalBadge({ status }: { status: keyof typeof APPROVAL_FILL }) {
  return <Insignia background={APPROVAL_FILL[status]}>{eventApprovalStatusLabel(status)}</Insignia>;
}

const RISK_TONE = { GREEN: "success", YELLOW: "warning", RED: "error" } as const;

export function RiskBadge({ level }: { level: RiskLevel | null }) {
  if (!level) {
    const [, , noRiskLevel] = tList("T-5103");
    return <span className="text-tinta-secundaria">{noRiskLevel}</span>;
  }
  return (
    <Badge tone={RISK_TONE[level]} className="whitespace-nowrap">
      {riskLevelLabel(level)}
    </Badge>
  );
}

/** El rojo enlaza el protocolo de crisis publicado en la Normativa. */
export function RedRiskNotice({ protocol }: { protocol: { id: string } | null }) {
  const [title, text, linkLabel, noProtocol] = tList("T-5105");
  return (
    <Banner tone="warning" title={title}>
      <p>{text}</p>
      {protocol ? (
        <p>
          <Link href={`/app/normativa/${protocol.id}`}>{linkLabel}</Link>
        </p>
      ) : (
        <p>{noProtocol}</p>
      )}
    </Banner>
  );
}

type Entry = EventApprovalDetail["entries"][number];

/** Qué pasó en ese paso: una versión enviada, una devolución o un cambio de semáforo. */
function entryHeading(entry: Entry): string {
  const [, sent, returned, riskChanged] = tList("T-5108");
  if (entry.kind === "SUBMITTED") return sent.replace("{versión}", String(entry.version));
  if (entry.kind === "RETURNED") return returned;
  const level = entry.riskLevel ? riskLevelLabel(entry.riskLevel).toLowerCase() : "";
  return riskChanged.replace("{nivel}", level);
}

/** La historia del aval, de la versión 1 a lo último, con quién hizo cada paso. */
export function EventApprovalHistory({
  entries,
  names,
  headingId,
}: {
  entries: Entry[];
  names: Map<string, string>;
  headingId: string;
}) {
  const [title] = tList("T-5108");
  const [, whyLabel] = tList("T-5103");
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-semibold">
        {title}
      </h3>
      <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
        {entries.map((entry) => {
          const who = entry.authorId ? (names.get(entry.authorId) ?? "—") : "—";
          return (
            <li key={entry.id} className="flex flex-col gap-1 border-l-2 border-borde pl-3">
              <p className="m-0 font-semibold">{entryHeading(entry)}</p>
              <p className="m-0 text-tinta-secundaria">
                {who} · {formatDateTime(entry.createdAt)}
              </p>
              {entry.kind === "SUBMITTED" ? (
                <>
                  <p className="m-0">
                    {entry.title}
                    {entry.eventOn ? ` · ${formatDay(entry.eventOn)}` : ""}
                  </p>
                  {entry.riskLevel ? (
                    <p className="m-0 flex flex-wrap items-center gap-2">
                      <RiskBadge level={entry.riskLevel} />
                      {entry.riskJustification ? (
                        <span>
                          <span className="text-tinta-secundaria">{whyLabel}: </span>
                          {entry.riskJustification}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  {entry.description ? <p className="m-0">{entry.description}</p> : null}
                </>
              ) : (
                <p className="m-0">{entry.note}</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
