import { getDb } from "@/db/client";
import { budgetLine, committeeBudget, eventApproval } from "@/modules/finance/schema";

/** Rubro abierto y solicitud de evento aún pendiente para probar el repaso previo al aval. */
export async function seedQuoteScope(committeeId: string) {
  const [budget] = await getDb()
    .insert(committeeBudget)
    .values({
      committeeId,
      year: 2027,
      status: "OPEN",
      studentDevelopmentApprovedOn: "2027-01-01",
      vpFinanceApprovedOn: "2027-01-02",
    })
    .returning();
  if (!budget) throw new Error("Falta presupuesto");
  const [line] = await getDb()
    .insert(budgetLine)
    .values({ budgetId: budget.id, name: "Montaje", assigned: 20000 })
    .returning();
  const [event] = await getDb()
    .insert(eventApproval)
    .values({ committeeId, budgetId: budget.id, title: "Evento sintético", eventOn: "2027-08-01" })
    .returning();
  if (!line || !event) throw new Error("Falta evento");
  return { eventId: event.id, lineId: line.id };
}
