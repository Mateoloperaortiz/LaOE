import type { ReactNode } from "react";
import type { MatchupView, Outcome, TeamRow } from "@/modules/competition";
import { Cronometro } from "@/modules/competition/components/Cronometro";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";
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
  hidden,
}: {
  context: PanelContext;
  operation: OperationName;
  children: ReactNode;
  className?: string;
  hidden?: Record<string, string>;
}) {
  return (
    <ActionForm action={competitionAction} className={className}>
      <HiddenFields
        values={{
          competitionId: context.competitionId,
          area: context.area,
          operation,
          ...hidden,
        }}
      />
      {children}
    </ActionForm>
  );
}

export function Submit({
  children,
  variant = "secundario",
}: {
  children: ReactNode;
  variant?: "primario" | "secundario" | "calido";
}) {
  return <AdminSubmitButton className={`boton-${variant} min-h-11`}>{children}</AdminSubmitButton>;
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

/** Los equipos como opciones de un selector. */
export const teamOptions = (teams: { id: string; number: number; name: string }[]) =>
  teams.map((team) => ({ value: team.id, label: `${team.number} ${team.name}` }));

/** El botón que quita a una persona; el nombre va adentro para el lector de pantalla. */
export function RemoveSubmit({ name }: { name: string }) {
  return (
    <Submit>
      <span aria-hidden="true">{t("T-2830")}</span>
      <span className="sr-only">{t("T-3158", { nombre: name })}</span>
    </Submit>
  );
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

/** Las vistas de una misma sección, como botones; la abierta va destacada. */
export function ViewLinks({
  label,
  views,
}: {
  label: string;
  views: ReadonlyArray<{ href: string; label: string; current: boolean }>;
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label={label}>
      {views.map((view) => (
        <Link
          key={view.href}
          href={view.href}
          aria-current={view.current ? "page" : undefined}
          className={`${view.current ? "boton-primario" : "boton-secundario"} min-h-11`}
        >
          {view.label}
        </Link>
      ))}
    </nav>
  );
}

/** Los puntos como se escriben en Colombia. */
export const formatPoints = (value: number) => value.toLocaleString("es-CO");
