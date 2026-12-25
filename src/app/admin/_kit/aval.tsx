import type { EventApprovalDetail, RiskLevel } from "@/modules/finance";
import { approvalStatusLabel, riskLevelLabel } from "@/modules/finance";
import { Insignia } from "@/shared/brand";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";

// Piezas del aval de evento que comparten «Avales», la página de finanzas del comité y la hoja para
// imprimir (ADR-197): el semáforo, el aviso del rojo y la historia de versiones.

/** El tono de `Badge` para el estado de un aval. */
export const APPROVAL_TONE = {
  PENDING: "aviso",
  APPROVED: "exito",
  REJECTED: "error",
  RETURNED: "info",
} as const;

const EVENT_COLORS = {
  PENDING: "paper",
  APPROVED: "azul",
  REJECTED: "naranja",
  RETURNED: "paper",
} as const;

/** El estado de un aval de evento en las finanzas del comité y en su presupuesto. */
export function EventApprovalBadge({ status }: { status: keyof typeof EVENT_COLORS }) {
  return <Insignia fondo={EVENT_COLORS[status]}>{approvalStatusLabel(status)}</Insignia>;
}

const RISK_TONE = { GREEN: "exito", YELLOW: "aviso", RED: "error" } as const;

export function RiesgoBadge({ level }: { level: RiskLevel | null }) {
  if (!level) {
    const [, , sinSemaforo] = tList("T-5103");
    return <span className="text-tinta-secundaria">{sinSemaforo}</span>;
  }
  return (
    <Badge tone={RISK_TONE[level]} className="whitespace-nowrap">
      {riskLevelLabel(level)}
    </Badge>
  );
}

/** El rojo enlaza el protocolo de crisis publicado en la Normativa. */
export function RiesgoRojo({ protocol }: { protocol: { id: string } | null }) {
  const [titulo, texto, enlace, sinProtocolo] = tList("T-5105");
  return (
    <Banner tone="aviso" title={titulo}>
      <p>{texto}</p>
      {protocol ? (
        <p>
          <Link href={`/app/normativa/${protocol.id}`}>{enlace}</Link>
        </p>
      ) : (
        <p>{sinProtocolo}</p>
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
export function AvalHistoria({
  entries,
  names,
  headingId,
}: {
  entries: Entry[];
  names: Map<string, string>;
  headingId: string;
}) {
  const [titulo] = tList("T-5108");
  const [, porQue] = tList("T-5103");
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-semibold">
        {titulo}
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
                      <RiesgoBadge level={entry.riskLevel} />
                      {entry.riskJustification ? (
                        <span>
                          <span className="text-tinta-secundaria">{porQue}: </span>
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
