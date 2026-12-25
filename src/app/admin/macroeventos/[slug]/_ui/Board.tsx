import { ElectionGuidance } from "@/modules/people/components/ElectionGuidance";
import { Campo, Casilla, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { type MacroContext, MacroForm, MemberSelect } from "./Fields";

type Role = { code: string; label: string };
type Member = { personId: string; fullName: string };
type Appointment = Member & {
  id: string;
  roleCode: string;
  roleLabel: string;
  coDirector: boolean;
};

function Seat({
  context,
  coDirector,
  row,
}: {
  context: MacroContext;
  coDirector: boolean;
  row: Appointment | undefined;
}) {
  const quitar = tList("T-2270")[3];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <div>
        <span className="text-tinta-suave">{coDirector ? t("T-2153") : t("T-2373")}: </span>
        {row ? (
          <Link className="underline" href={`/admin/personas/${row.personId}`}>
            {row.fullName}
          </Link>
        ) : (
          <span>{t("T-2357")}</span>
        )}
      </div>
      {row ? (
        <MacroForm context={context} operation="remove-director">
          <input type="hidden" name="appointmentId" value={row.id} />
          <AdminSubmitButton
            className="min-h-11 min-w-11 underline"
            type="submit"
            aria-label={`${quitar} · ${row.fullName}`}
          >
            {quitar}
          </AdminSubmitButton>
        </MacroForm>
      ) : null}
    </div>
  );
}

function AppointForm({
  context,
  roles,
  members,
}: {
  context: MacroContext;
  roles: Role[];
  members: Member[];
}) {
  const [cargo, persona] = tList("T-2270");
  const [excepcion, ayuda] = tList("T-2283");
  return (
    <section aria-labelledby="nombrar" className="flex flex-col gap-4">
      <h2 id="nombrar" className="text-display-md">
        {t("T-2374")}
      </h2>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2267")}</p>
      <MacroForm
        context={context}
        operation="add-director"
        className="flex max-w-xl flex-col gap-4"
      >
        <Campo id="roleCode" label={cargo}>
          <select id="roleCode" name="roleCode" className={inputClass} required defaultValue="">
            <option value="">—</option>
            {roles.map((role) => (
              <option key={role.code} value={role.code}>
                {role.label}
              </option>
            ))}
          </select>
        </Campo>
        <MemberSelect members={members} name="personId" label={persona} />
        <Casilla id="coDirector" name="coDirector" label={t("T-2153")} />
        <Campo id="overrideReason" label={excepcion} help={ayuda}>
          <input id="overrideReason" name="overrideReason" className={inputClass} />
        </Campo>
        <AdminSubmitButton className="boton-primario self-start" type="submit">
          {t("T-2374")}
        </AdminSubmitButton>
      </MacroForm>
    </section>
  );
}

export function Board({
  context,
  roles,
  board,
  members,
  hasEdition,
  editionsHref,
}: {
  context: MacroContext;
  roles: Role[];
  board: Appointment[];
  members: Member[];
  hasEdition: boolean;
  editionsHref: string;
}) {
  // Los cargos históricos retirados siguen siendo visibles y removibles.
  const visibleRoles = [
    ...roles,
    ...board
      .filter((row) => !roles.some((role) => role.code === row.roleCode))
      .filter(
        (row, index, rows) => rows.findIndex((other) => other.roleCode === row.roleCode) === index,
      )
      .map((row) => ({ code: row.roleCode, label: row.roleLabel })),
  ];
  return (
    <div className="flex flex-col gap-8">
      <ElectionGuidance />
      {!hasEdition ? (
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-prose text-tinta-suave">{t("T-2354")}</p>
          <Link className="boton-secundario" href={editionsHref}>
            {t("T-2356")}
          </Link>
        </div>
      ) : null}
      <ul className="m-0 list-none divide-y divide-borde border-y border-borde p-0">
        {visibleRoles.map((role) => (
          <li key={role.code} className="grid gap-3 py-4 lg:grid-cols-[minmax(12rem,1fr)_2fr]">
            <h3 className="font-semibold">{role.label}</h3>
            <div className="flex flex-col gap-3">
              {[false, true].map((coDirector) => (
                <Seat
                  key={String(coDirector)}
                  context={context}
                  coDirector={coDirector}
                  row={board.find(
                    (item) => item.roleCode === role.code && item.coDirector === coDirector,
                  )}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
      {hasEdition ? (
        <AppointForm
          context={context}
          roles={roles}
          members={members.filter(
            (member) => !board.some((row) => row.personId === member.personId),
          )}
        />
      ) : null}
    </div>
  );
}
