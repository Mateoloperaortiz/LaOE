import type { ReactNode } from "react";
import type { MatchupView, Outcome, TeamRow } from "@/modules/competition";
import { Cronometro } from "@/modules/competition/components/Cronometro";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { competitionAction } from "../actions";
import type { OperationName } from "../operations";

// Piezas comunes del panel de The Games: cada formulario lleva la competencia, la pestaña de vuelta y
// la operación, y lo recibe el despachador de actions.ts.

export interface PanelContext {
  competitionId: string;
  area: string;
}

export function OperationForm({
  context,
  operation,
  children,
  className,
  hidden = {},
}: {
  context: PanelContext;
  operation: OperationName;
  children: ReactNode;
  className?: string;
  hidden?: Record<string, string>;
}) {
  return (
    <ActionForm action={competitionAction} className={className}>
      <input type="hidden" name="competitionId" value={context.competitionId} />
      <input type="hidden" name="area" value={context.area} />
      <input type="hidden" name="operation" value={operation} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
    </ActionForm>
  );
}

export function Submit({
  children,
  variant = "secundario",
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primario" | "secundario" | "calido";
  name?: string;
  value?: string;
}) {
  return (
    <AdminSubmitButton
      type="submit"
      className={`boton-${variant} min-h-11`}
      {...(name ? { name } : {})}
      {...(value ? { value } : {})}
    >
      {children}
    </AdminSubmitButton>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-display-md">{title}</h2>
      {children}
    </section>
  );
}

export function TeamChip({
  team,
}: {
  team: { number: number; name: string; color: string | null };
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className="inline-block size-3 shrink-0 rounded-full border border-borde"
        style={team.color ? { backgroundColor: team.color } : undefined}
      />
      <span className="tabular-nums text-tinta-suave">{team.number}</span>
      <span className="font-semibold">{team.name}</span>
    </span>
  );
}

/** Los equipos que siguen compitiendo: los que pueden jugar, sumar y apostar. */
export const activeTeams = (teams: TeamRow[]) => teams.filter((team) => team.status === "ACTIVE");

export function TeamOptions({ teams }: { teams: { id: string; number: number; name: string }[] }) {
  return teams.map((team) => (
    <option key={team.id} value={team.id}>
      {team.number} {team.name}
    </option>
  ));
}

/** Lo que le queda a la rotación en juego, contado desde la hora del servidor. */
export function RotationClock({
  endsAt,
  serverNow,
  className,
}: {
  endsAt: Date;
  serverNow: string;
  className: string;
}) {
  const [left, done] = tList("T-2881");
  return (
    <Cronometro
      endsAt={endsAt.toISOString()}
      serverNow={serverNow}
      labels={{ left, done }}
      className={className}
    />
  );
}

/** Los tres desenlaces en el orden en que se ofrecen. */
export const OUTCOME_BUTTON_ORDER = [
  "A_WIN",
  "DRAW",
  "B_WIN",
] as const satisfies readonly Outcome[];

export function outcomeLabel(matchup: MatchupView, outcome: Outcome): string {
  if (outcome === "DRAW") return t("T-2847");
  const winner = outcome === "A_WIN" ? matchup.teamA : matchup.teamB;
  return t("T-2846", { equipo: winner.name });
}

/** El mismo desenlace en minúscula, para dentro de una frase. */
export function outcomeInline(matchup: MatchupView, outcome: Outcome): string {
  const label = outcomeLabel(matchup, outcome);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function ColumnHeads({
  columns,
  className = "py-2",
}: {
  columns: readonly string[];
  className?: string;
}) {
  return columns.map((column) => (
    <th key={column} scope="col" className={className}>
      {column}
    </th>
  ));
}

/** El botón que publica en la vitrina lo que está oculto, o al revés. */
export function VisibilityForm({
  context,
  operation,
  visible,
  labels: [show, hide],
}: {
  context: PanelContext;
  operation: OperationName;
  visible: boolean;
  labels: readonly [show: string, hide: string];
}) {
  return (
    <OperationForm
      context={context}
      operation={operation}
      hidden={{ visible: visible ? "0" : "1" }}
    >
      <Submit variant={visible ? "secundario" : "primario"}>{visible ? hide : show}</Submit>
    </OperationForm>
  );
}
