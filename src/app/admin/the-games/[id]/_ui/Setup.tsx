import { type BaseRow, COMPETITION_STATUSES, type CompetitionRow } from "@/modules/competition";
import { Campo, Casilla, inputClass } from "@/shared/admin-kit/AdminFields";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { OperationForm, type PanelContext, Section, Submit } from "./shared";

// Preparación de The Games (ADR-089): los ajustes y el estado de la edición, y las bases por jornada.

export function Resumen({
  context,
  competition,
  counts,
  forms,
  isAdmin,
}: {
  context: PanelContext;
  competition: CompetitionRow;
  counts: { teams: number; bases: number; rotations: number };
  forms: Array<{ id: string; label: string }>;
  isAdmin: boolean;
}) {
  const statuses = tLabels("T-2804", COMPETITION_STATUSES);
  const [nombre, dia1, dia2, formulario, apuestas, puntos, propio] = tList("T-2806");
  const actions = tLabels("T-2808", COMPETITION_STATUSES);
  const closed = competition.status === "FINISHED" || competition.status === "ARCHIVED";
  return (
    <Section title={tList("T-2805")[0]}>
      <p>
        {t("T-2810", {
          estado: statuses[competition.status] ?? competition.status,
          equipos: counts.teams,
          bases: counts.bases,
          rotaciones: counts.rotations,
        })}
      </p>
      <div className="flex flex-wrap gap-3">
        {COMPETITION_STATUSES.map((status, index) =>
          status === competition.status || (closed && !isAdmin && index < 2) ? null : (
            <OperationForm key={status} context={context} operation="status" hidden={{ status }}>
              <Submit variant={status === "LIVE" ? "primario" : "secundario"}>
                {actions[status]}
              </Submit>
            </OperationForm>
          ),
        )}
        <Link
          className="boton-secundario min-h-11"
          href={`/api/v1/the-games/${competition.slug}`}
          prefetch={false}
        >
          {t("T-2809")}
        </Link>
      </div>
      <OperationForm
        context={context}
        operation="settings"
        className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <Campo id="name" label={nombre}>
          <input id="name" name="name" className={inputClass} defaultValue={competition.name} />
        </Campo>
        <Campo id="registrationFormId" label={formulario}>
          <select
            id="registrationFormId"
            name="registrationFormId"
            className={inputClass}
            defaultValue={competition.registrationFormId ?? ""}
          >
            <option value="">—</option>
            {forms.map((form) => (
              <option key={form.id} value={form.id}>
                {form.label}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="firstDayOn" label={dia1}>
          <input
            id="firstDayOn"
            name="firstDayOn"
            type="date"
            className={inputClass}
            defaultValue={competition.firstDayOn ?? ""}
          />
        </Campo>
        <Campo id="secondDayOn" label={dia2}>
          <input
            id="secondDayOn"
            name="secondDayOn"
            type="date"
            className={inputClass}
            defaultValue={competition.secondDayOn ?? ""}
          />
        </Campo>
        <Campo id="startingCredits" label={puntos}>
          <input
            id="startingCredits"
            name="startingCredits"
            type="number"
            min={0}
            className={inputClass}
            defaultValue={competition.startingCredits ?? ""}
          />
        </Campo>
        <div className="flex flex-col gap-2">
          <Casilla
            id="bettingEnabled"
            name="bettingEnabled"
            label={apuestas}
            defaultChecked={competition.bettingEnabled}
          />
          <Casilla
            id="allowSelfBet"
            name="allowSelfBet"
            label={propio}
            defaultChecked={competition.allowSelfBet}
          />
        </div>
        <div className="sm:col-span-2">
          <Submit variant="primario">{t("T-2807")}</Submit>
        </div>
      </OperationForm>
    </Section>
  );
}

/** Una base que ya existe o, sin `base`, la que se agrega a la jornada. */
function BaseForm({
  context,
  day,
  base,
  nextNumber,
}: {
  context: PanelContext;
  day: 1 | 2;
  base?: BaseRow;
  /** El orden que se propone para la base nueva, contado desde 1 como en la pantalla. */
  nextNumber: number;
}) {
  const [orden, nombre, tipo, lugar] = tList("T-2823");
  const [normal, macro] = tList("T-2824");
  const fieldId = (field: string) => (base ? `${field}-${base.id}` : `new-${field}-${day}`);
  return (
    <OperationForm
      context={context}
      operation="save-base"
      hidden={{ ...(base ? { baseId: base.id } : {}), day: String(day) }}
      className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[5rem_1fr_12rem_1fr_auto]"
    >
      <Campo id={fieldId("order")} label={orden}>
        <input
          id={fieldId("order")}
          name="orderIndex"
          type="number"
          min={base ? 0 : 1}
          className={inputClass}
          defaultValue={base ? base.orderIndex + 1 : nextNumber}
        />
      </Campo>
      <Campo id={fieldId("name")} label={nombre}>
        <input
          id={fieldId("name")}
          name="name"
          required
          className={inputClass}
          defaultValue={base?.name}
        />
      </Campo>
      <Campo id={fieldId("kind")} label={tipo}>
        <select id={fieldId("kind")} name="kind" className={inputClass} defaultValue={base?.kind}>
          <option value="NORMAL">{normal}</option>
          <option value="MACRO">{macro}</option>
        </select>
      </Campo>
      <Campo id={fieldId("location")} label={lugar}>
        <input
          id={fieldId("location")}
          name="location"
          className={inputClass}
          defaultValue={base ? (base.location ?? "") : undefined}
        />
      </Campo>
      <Submit variant={base ? "secundario" : "primario"}>{t(base ? "T-253" : "T-2826")}</Submit>
    </OperationForm>
  );
}

export function Bases({ context, bases }: { context: PanelContext; bases: BaseRow[] }) {
  return (
    <Section title={tList("T-2805")[2]}>
      {([1, 2] as const).map((day) => {
        const own = bases.filter((base) => base.day === day);
        const nextNumber = Math.max(0, ...own.map((base) => base.orderIndex + 1)) + 1;
        return (
          <div key={day} className="flex flex-col gap-3">
            <h3 className="text-titulo-md">{t("T-2825", { dia: day })}</h3>
            {own.length === 0 ? (
              <p className="text-tinta-suave">{t("T-2889")}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
                {own.map((base) => (
                  <li key={base.id} className="py-2">
                    <BaseForm context={context} day={day} base={base} nextNumber={nextNumber} />
                  </li>
                ))}
              </ul>
            )}
            <BaseForm context={context} day={day} nextNumber={nextNumber} />
          </div>
        );
      })}
    </Section>
  );
}
