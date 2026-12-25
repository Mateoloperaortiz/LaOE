import type { ReactNode } from "react";
import type { BaseRow, StaffRow, SupportRow } from "@/modules/competition";
import { ImportarPersonal } from "@/modules/competition/components/ImportarPersonal";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { importStaffAction } from "../actions";
import { OperationForm, type PanelContext, Section, Submit } from "./shared";

// El personal de la edición (ADR-089): los operadores y, por jornada, los líderes y el apoyo de cada
// base, que salen de la hoja del GAP (ADR-101).

type StaffTables = {
  staff: StaffRow[];
  support: SupportRow[];
  bases: BaseRow[];
  /** Los líderes que ya eligieron contraseña. */
  withPassword: ReadonlySet<string>;
};

/** Una persona del personal con su botón para quitarla; el nombre va en el botón para el lector de
 *  pantalla. */
function RemovablePerson({
  context,
  name,
  operation,
  hidden,
  badge,
}: {
  context: PanelContext;
  name: string;
  operation: "remove-staff" | "remove-support";
  hidden: Record<string, string>;
  badge?: string | null;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span>{name}</span>
      {badge ? (
        <span className="rounded-full bg-oe-yellow-soft px-2 py-0.5 text-xs font-semibold text-oe-navy">
          {badge}
        </span>
      ) : null}
      <OperationForm context={context} operation={operation} hidden={hidden}>
        <Submit>
          <span aria-hidden="true">{t("T-2830")}</span>
          <span className="sr-only">{t("T-3158", { nombre: name })}</span>
        </Submit>
      </OperationForm>
    </li>
  );
}

function Role({ label, children }: { label: string; children: ReactNode[] }) {
  return (
    <div className="contents">
      <dt className="text-sm text-tinta-suave">{label}</dt>
      <dd className="m-0">
        {children.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">{children}</ul>
        ) : (
          <span className="text-tinta-suave">{t("T-3159")}</span>
        )}
      </dd>
    </div>
  );
}

/** Una base con sus líderes y su apoyo por función. */
function BaseCrew({
  context,
  base,
  leaders,
  helpers,
  withPassword,
}: {
  context: PanelContext;
  base: BaseRow;
  leaders: StaffRow[];
  helpers: SupportRow[];
  withPassword: ReadonlySet<string>;
}) {
  const [lider, calificador, veedores, vars] = tList("T-3155");
  const supportRoles = [
    ["GRADER", calificador],
    ["OVERSEER", veedores],
    ["VAR", vars],
  ] as const;
  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="font-semibold">
        {base.name}
        {base.location ? (
          <span className="font-normal text-tinta-suave"> · {base.location}</span>
        ) : null}
      </p>
      <dl className="m-0 grid grid-cols-1 gap-2 sm:grid-cols-[8rem_1fr]">
        <Role label={lider}>
          {leaders
            .filter((row) => row.baseId === base.id)
            .map((row) => (
              <RemovablePerson
                key={row.id}
                context={context}
                name={row.fullName}
                operation="remove-staff"
                hidden={{ staffId: row.id }}
                badge={withPassword.has(row.personId) ? null : t("T-3156")}
              />
            ))}
        </Role>
        {supportRoles.map(([role, label]) => (
          <Role key={role} label={label}>
            {helpers
              .filter((row) => row.baseId === base.id && row.role === role)
              .map((row) => (
                <RemovablePerson
                  key={row.id}
                  context={context}
                  name={row.fullName}
                  operation="remove-support"
                  hidden={{ supportId: row.id }}
                />
              ))}
          </Role>
        ))}
      </dl>
    </li>
  );
}

/** El personal de una jornada, base por base. Una jornada sin nadie asignado no se pinta. */
function DayStaff({
  context,
  day,
  tables: { staff, support, bases, withPassword },
  isAdmin,
}: {
  context: PanelContext;
  day: 1 | 2;
  tables: StaffTables;
  isAdmin: boolean;
}) {
  const days = tList("T-3048");
  const dayBases = bases.filter((item) => item.day === day);
  const ids = new Set(dayBases.map((item) => item.id));
  const leaders = staff.filter(
    (row) => row.role === "JUDGE" && row.baseId !== null && ids.has(row.baseId),
  );
  const helpers = support.filter((row) => ids.has(row.baseId));
  if (leaders.length === 0 && helpers.length === 0) return null;
  const withoutPassword = new Set(
    leaders.filter((row) => !withPassword.has(row.personId)).map((row) => row.personId),
  ).size;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">
        {t("T-2825", { dia: day })} · {days[day - 1]}
      </h3>
      <p className="text-sm text-tinta-suave">
        {t("T-3160", {
          lideres: leaders.length,
          sinClave: withoutPassword,
          apoyo: helpers.length,
        })}
        {isAdmin && withoutPassword > 0 ? (
          <>
            {" · "}
            <Link href="/admin/personas/activacion" className="underline">
              {t("T-3157")}
            </Link>
          </>
        ) : null}
      </p>
      <ol className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {dayBases.map((base) => (
          <BaseCrew
            key={base.id}
            context={context}
            base={base}
            leaders={leaders}
            helpers={helpers}
            withPassword={withPassword}
          />
        ))}
      </ol>
    </section>
  );
}

export function Personal({
  context,
  tables,
  members,
  canImport,
  isAdmin,
}: {
  context: PanelContext;
  tables: StaffTables;
  members: Array<{ personId: string; fullName: string }>;
  /** ADMIN o la Dirección cargan la hoja del GAP. */
  canImport: boolean;
  isAdmin: boolean;
}) {
  const { staff, support, bases } = tables;
  const [operador, juez] = tList("T-2827");
  const [persona, rol, base] = tList("T-2829");
  const operators = staff.filter((row) => row.role === "OPERATOR");
  return (
    <Section title={tList("T-2805")[3]}>
      {canImport ? (
        <ImportarPersonal
          competitionId={context.competitionId}
          action={importStaffAction}
          labels={{
            title: t("T-3124"),
            help: t("T-3125"),
            sheet: t("T-3126"),
            day: t("T-3127"),
            days: tList("T-3048"),
            review: t("T-3128"),
            pending: t("T-3020"),
            blocked: t("T-2924"),
            more: t("T-2922"),
            partial: t("T-3132"),
            removals: t("T-3134"),
          }}
        />
      ) : null}
      {staff.length > 0 || support.length > 0 ? null : (
        <p className="text-tinta-suave">{t("T-2887")}</p>
      )}
      {operators.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("T-3154")}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {operators.map((row) => (
              <RemovablePerson
                key={row.id}
                context={context}
                name={row.fullName}
                operation="remove-staff"
                hidden={{ staffId: row.id }}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {([1, 2] as const).map((day) => (
        <DayStaff key={day} context={context} day={day} tables={tables} isAdmin={isAdmin} />
      ))}
      <OperationForm
        context={context}
        operation="assign-staff"
        className="grid max-w-3xl grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_10rem_1fr_auto]"
      >
        <Campo id="staff-person" label={persona}>
          <select id="staff-person" name="personId" required className={inputClass}>
            <option value="">—</option>
            {members.map((member) => (
              <option key={member.personId} value={member.personId}>
                {member.fullName}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="staff-role" label={rol}>
          <select id="staff-role" name="role" className={inputClass} defaultValue="JUDGE">
            <option value="JUDGE">{juez}</option>
            <option value="OPERATOR">{operador}</option>
          </select>
        </Campo>
        <Campo id="staff-base" label={base}>
          <select id="staff-base" name="baseId" className={inputClass}>
            <option value="">—</option>
            {bases.map((item) => (
              <option key={item.id} value={item.id}>
                {`${t("T-2825", { dia: item.day })} · ${item.name}`}
              </option>
            ))}
          </select>
        </Campo>
        <Submit variant="primario">{t("T-2828")}</Submit>
      </OperationForm>
    </Section>
  );
}
