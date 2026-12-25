import { SelectField, TextField } from "@/app/admin/_kit/fields";
import {
  type BaseRow,
  COMPETITION_STATUSES,
  type CompetitionRow,
  DAYS,
  type Day,
} from "@/modules/competition";
import { AdminCheckbox } from "@/shared/admin-kit/AdminFields";
import { labeledOptions } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { OperationForm, type PanelContext, Section, Submit } from "./shared";

// Preparación de The Games (ADR-089): los ajustes y el estado de la edición, y las bases por jornada.

type FormOption = { id: string; label: string };

function SettingsForm({
  context,
  competition,
  forms,
}: {
  context: PanelContext;
  competition: CompetitionRow;
  forms: FormOption[];
}) {
  const [name, firstDay, secondDay, registrationForm, betting, startingCredits, selfBet] =
    tList("T-2806");
  return (
    <OperationForm
      context={context}
      operation="settings"
      className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2"
    >
      <TextField id="name" label={name} name="name" defaultValue={competition.name} />
      <SelectField
        id="registrationFormId"
        label={registrationForm}
        name="registrationFormId"
        defaultValue={competition.registrationFormId ?? ""}
        blank="—"
        options={labeledOptions(forms)}
      />
      <TextField
        id="firstDayOn"
        label={firstDay}
        name="firstDayOn"
        type="date"
        defaultValue={competition.firstDayOn ?? ""}
      />
      <TextField
        id="secondDayOn"
        label={secondDay}
        name="secondDayOn"
        type="date"
        defaultValue={competition.secondDayOn ?? ""}
      />
      <TextField
        id="startingCredits"
        label={startingCredits}
        name="startingCredits"
        type="number"
        min={0}
        defaultValue={competition.startingCredits ?? ""}
      />
      <div className="flex flex-col gap-2">
        <AdminCheckbox
          id="bettingEnabled"
          name="bettingEnabled"
          label={betting}
          defaultChecked={competition.bettingEnabled}
        />
        <AdminCheckbox
          id="allowSelfBet"
          name="allowSelfBet"
          label={selfBet}
          defaultChecked={competition.allowSelfBet}
        />
      </div>
      <div className="sm:col-span-2">
        <Submit variant="primario">{t("T-2807")}</Submit>
      </div>
    </OperationForm>
  );
}

export function Summary({
  context,
  competition,
  counts,
  forms,
  isAdmin,
}: {
  context: PanelContext;
  competition: CompetitionRow;
  counts: { teams: number; bases: number; rotations: number };
  forms: FormOption[];
  isAdmin: boolean;
}) {
  const statuses = tLabels("T-2804", COMPETITION_STATUSES);
  const actions = tLabels("T-2808", COMPETITION_STATUSES);
  const closed = competition.status === "FINISHED" || competition.status === "ARCHIVED";
  const canReopen = !closed || isAdmin;
  const nextStatuses = COMPETITION_STATUSES.filter(
    (status) =>
      status !== competition.status &&
      (canReopen || status === "FINISHED" || status === "ARCHIVED"),
  );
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
        {nextStatuses.map((status) => (
          <OperationForm key={status} context={context} operation="status" hidden={{ status }}>
            <Submit variant={status === "LIVE" ? "primario" : "secundario"}>
              {actions[status]}
            </Submit>
          </OperationForm>
        ))}
        <Link
          className="boton-secundario min-h-11"
          href={`/api/v1/the-games/${competition.slug}`}
          prefetch={false}
        >
          {t("T-2809")}
        </Link>
      </div>
      <SettingsForm context={context} competition={competition} forms={forms} />
    </Section>
  );
}

/** Una base que ya existe o, sin `base`, la que se agrega a la jornada. */
function BaseForm({
  context,
  day,
  base,
  order,
}: {
  context: PanelContext;
  day: Day;
  base?: BaseRow;
  /** Contado desde 1, como en la pantalla. */
  order: number;
}) {
  const [orderLabel, nameLabel, kindLabel, locationLabel] = tList("T-2823");
  const [normal, macro] = tList("T-2824");
  const fieldId = (field: string) => (base ? `${field}-${base.id}` : `new-${field}-${day}`);
  return (
    <OperationForm
      context={context}
      operation="save-base"
      hidden={{ ...(base ? { baseId: base.id } : {}), day: String(day) }}
      className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[5rem_1fr_12rem_1fr_auto]"
    >
      <TextField
        id={fieldId("order")}
        label={orderLabel}
        name="orderIndex"
        type="number"
        min={base ? 0 : 1}
        defaultValue={order}
      />
      <TextField
        id={fieldId("name")}
        label={nameLabel}
        name="name"
        required
        defaultValue={base?.name}
      />
      <SelectField
        id={fieldId("kind")}
        label={kindLabel}
        name="kind"
        defaultValue={base?.kind}
        options={[
          { value: "NORMAL", label: normal },
          { value: "MACRO", label: macro },
        ]}
      />
      <TextField
        id={fieldId("location")}
        label={locationLabel}
        name="location"
        defaultValue={base ? (base.location ?? "") : undefined}
      />
      <Submit variant={base ? "secundario" : "primario"}>{t(base ? "T-253" : "T-2826")}</Submit>
    </OperationForm>
  );
}

export function Bases({ context, bases }: { context: PanelContext; bases: BaseRow[] }) {
  return (
    <Section title={tList("T-2805")[2]}>
      {DAYS.map((day) => {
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
                    <BaseForm context={context} day={day} base={base} order={base.orderIndex + 1} />
                  </li>
                ))}
              </ul>
            )}
            <BaseForm context={context} day={day} order={nextNumber} />
          </div>
        );
      })}
    </Section>
  );
}
