import { Section } from "@/app/admin/_kit/Section";
import { approvalStatusLabel, type BudgetSummary } from "@/modules/finance";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { civil } from "./format";

const APPROVAL_COLORS = {
  PENDING: "paper",
  APPROVED: "azul",
  REJECTED: "naranja",
  RETURNED: "paper",
} as const;

export function Prerequests({ prerequests }: { prerequests: BudgetSummary["prerequests"] }) {
  return (
    <Section id="presolicitudes" title={tList("T-2302")[2]}>
      {prerequests.length === 0 ? (
        <p className="text-sm text-tinta-suave">{tList("T-2311")[1]}</p>
      ) : (
        <ul className="flex list-none flex-col gap-1 p-0 text-sm">
          {prerequests.map((item) => (
            <li key={item.id}>
              {item.month} · {civil(item.submittedOn)}
              {item.notes ? ` · ${item.notes}` : ""}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function EventApprovals({ approvals }: { approvals: BudgetSummary["approvals"] }) {
  // El aval de evento lo decide la Presidencia por su cargo (ADR-195), no esta página.
  const loDecide = tList("T-5086")[3].replace(
    "{cargo}",
    tLabels("T-444", APPOINTMENT_KINDS).PRESIDENT,
  );
  return (
    <Section id="avales" title={tList("T-2302")[3]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2301")}</p>
      {approvals.length === 0 ? (
        <p className="text-sm text-tinta-suave">{tList("T-2311")[2]}</p>
      ) : (
        <ul className="flex list-none flex-col gap-3 p-0 text-sm">
          {approvals.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 rounded-[var(--radius-cartel)] border border-borde p-3"
            >
              <p>
                <span className="font-semibold">{item.title}</span> · {civil(item.eventOn)}{" "}
                <Insignia fondo={APPROVAL_COLORS[item.status]}>
                  {approvalStatusLabel(item.status)}
                </Insignia>
                <span className="text-tinta-suave"> · {formatDateTime(item.requestedAt)}</span>
              </p>
              {item.description ? <p className="text-tinta-suave">{item.description}</p> : null}
              {item.decisionNote ? <p>{item.decisionNote}</p> : null}
              {item.status === "PENDING" ? <p className="text-tinta-suave">{loDecide}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function Movements({ summary: { expenses, transfers } }: { summary: BudgetSummary }) {
  return (
    <Section id="movimientos" title={tList("T-2302")[4]}>
      {expenses.length === 0 && transfers.length === 0 ? (
        <p className="text-sm text-tinta-suave">{tList("T-2311")[0]}</p>
      ) : (
        <ul className="flex list-none flex-col gap-1 p-0 text-sm">
          {expenses.map((item) => (
            <li key={item.id}>
              {civil(item.spentOn)} · {item.lineName} · {formatExactMoney(item.amount)} ·{" "}
              {item.description}
              {item.supplier ? ` · ${item.supplier}` : ""}
              {item.approvalTitle ? ` · ${item.approvalTitle}` : ""}
            </li>
          ))}
          {transfers.map((item) => (
            <li key={item.id}>
              {formatDateTime(item.createdAt)} · {item.fromLineName} → {item.toLineName} ·{" "}
              {formatExactMoney(item.amount)} · {item.reason}
              {item.approvalTitle ? ` · ${item.approvalTitle}` : ""}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
