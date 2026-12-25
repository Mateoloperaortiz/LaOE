import { type Actor, runCommand } from "@/db/tx";
import type { BoardDecision } from "@/modules/people";
import {
  type ApproveBudgetInput,
  approveBudget,
  type BudgetInput,
  type BudgetLinesInput,
  closeBudget,
  createBudget,
  openBudget,
  type SanctionBudgetInput,
  sanctionBudget,
  setBudgetLines,
  updateBudget,
} from "./budgets";
import {
  type ApprovalRequestInput,
  type ApprovalReturnInput,
  type ApprovalRiskInput,
  type ApprovalScope,
  type ApprovalVersionInput,
  changeEventApprovalRisk,
  decideEventApproval,
  requestEventApproval,
  resubmitEventApproval,
  returnEventApproval,
} from "./event-approvals";
import { type MovementScope, type PrerequestInput, submitPrerequest } from "./movements";

// Comandos del módulo (ADR-003): cada uno corre en runCommand con auditoría. src/app exige ADMIN para
// los presupuestos y FINANCE del comité para lo que el comité pide; el cargo que revisa un aval de
// evento lo comprueba el dominio (ADR-195).

export function createBudgetAs(actor: Actor, input: BudgetInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createBudget(ctx, input));
}

export function updateBudgetAs(actor: Actor, id: string, input: BudgetInput): Promise<void> {
  return runCommand(actor, (ctx) => updateBudget(ctx, id, input));
}

export function setBudgetLinesAs(actor: Actor, id: string, input: BudgetLinesInput): Promise<void> {
  return runCommand(actor, (ctx) => setBudgetLines(ctx, id, input));
}

export function approveBudgetAs(
  actor: Actor,
  id: string,
  input: ApproveBudgetInput,
): Promise<void> {
  return runCommand(actor, (ctx) => approveBudget(ctx, id, input));
}

export function openBudgetAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => openBudget(ctx, id));
}

export function closeBudgetAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => closeBudget(ctx, id));
}

export function sanctionBudgetAs(
  actor: Actor,
  id: string,
  input: SanctionBudgetInput,
): Promise<void> {
  return runCommand(actor, (ctx) => sanctionBudget(ctx, id, input));
}

// `scope` es el comité de la página de finanzas (ADR-122): lo que es de otro comité responde como si
// no existiera.

export function submitPrerequestAs(
  actor: Actor,
  input: PrerequestInput,
  scope: MovementScope,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => submitPrerequest(ctx, input, scope));
}

export function requestEventApprovalAs(
  actor: Actor,
  input: ApprovalRequestInput,
): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => requestEventApproval(ctx, input));
}

export function decideEventApprovalAs(
  actor: Actor,
  id: string,
  input: BoardDecision,
): Promise<void> {
  return runCommand(actor, (ctx) => decideEventApproval(ctx, id, input));
}

export function returnEventApprovalAs(
  actor: Actor,
  id: string,
  input: ApprovalReturnInput,
): Promise<void> {
  return runCommand(actor, (ctx) => returnEventApproval(ctx, id, input));
}

export function resubmitEventApprovalAs(
  actor: Actor,
  id: string,
  input: ApprovalVersionInput,
  scope: ApprovalScope,
): Promise<void> {
  return runCommand(actor, (ctx) => resubmitEventApproval(ctx, id, input, scope));
}

export function changeEventApprovalRiskAs(
  actor: Actor,
  id: string,
  input: ApprovalRiskInput,
): Promise<void> {
  return runCommand(actor, (ctx) => changeEventApprovalRisk(ctx, id, input));
}
