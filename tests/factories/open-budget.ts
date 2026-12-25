import { type Actor, SYSTEM_ACTOR } from "@/db/tx";
import { getBudgetSummary } from "@/modules/finance";
import {
  approveBudgetAs,
  createBudgetAs,
  openBudgetAs,
  setBudgetLinesAs,
} from "@/modules/finance/domain/commands";
import { recordVpFinanceApprovalDate } from "./index";

type Line = Parameters<typeof setBudgetLinesAs>[2]["lines"][number];

/** Le carga los rubros a un borrador, le deja sus dos aprobaciones y lo abre. Devuelve el id de cada rubro. */
export async function openDraftBudget<const Lines extends readonly Line[]>(
  budgetId: string,
  lines: Lines,
  who: Actor = SYSTEM_ACTOR,
): Promise<{ [Index in keyof Lines]: string }> {
  await setBudgetLinesAs(who, budgetId, { lines: [...lines] });
  await approveBudgetAs(who, budgetId, { approver: "STUDENT_DEVELOPMENT", on: "2026-01-09" });
  await recordVpFinanceApprovalDate(budgetId, "2026-01-10");
  await openBudgetAs(who, budgetId);
  const saved = (await getBudgetSummary(budgetId))?.rawLines ?? [];
  return lines.map(({ name }) => {
    const line = saved.find((one) => one.name === name);
    if (!line) throw new Error(`falta el rubro ${name}`);
    return line.id;
  }) as { [Index in keyof Lines]: string };
}

/** El presupuesto ordinario de 2026 de un comité, abierto con 1000 en Logística y 500 en Alimentación. */
export async function seedOpenBudget(committeeId: string, who: Actor = SYSTEM_ACTOR) {
  const { id } = await createBudgetAs(who, { committeeId, year: 2026 });
  const [logistics, catering] = await openDraftBudget(
    id,
    [
      { name: "Logística", assigned: 1000, sortOrder: 1 },
      { name: "Alimentación", assigned: 500, sortOrder: 2 },
    ],
    who,
  );
  return { id, logistics, catering };
}
