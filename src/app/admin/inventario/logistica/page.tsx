import { requireInventoryAccess } from "@/app/_authz/inventory";
import { personNames } from "@/app/_lib/person-names";
import { editionLabel, listEditions, listMacroevents } from "@/modules/events";
import type { InventoryContext } from "@/modules/inventory";
import { type ActiveMemberRef, listActiveMemberRefs, listAllCommittees } from "@/modules/people";
import { listAllTerms } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { dayKeyFor } from "@/shared/lib/dates-pure";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Select } from "@/shared/ui/Field";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { EmptyState } from "@/shared/ui/States";
import { Surface } from "@/shared/ui/Surface";
import { WorkTable } from "@/shared/ui/WorkTable";
import { InventoryFrame } from "../_ui/InventoryFrame";
import { directorAction, grantAction } from "../actions";

// Las direcciones logísticas y los permisos para reservar (ADR-150): la VP nombra y retira solo
// cargos de Logística, y habilita o quita el permiso de reservar ligado a cada cargo concreto.

export default async function InventoryLogisticsPage({
  searchParams,
}: PageProps<"/admin/inventario/logistica">) {
  const { context } = await requireInventoryAccess("/admin/inventario/logistica", "MANAGE");
  const [query, members, committees, editions, macroevents, terms, names] = await Promise.all([
    searchParams,
    listActiveMemberRefs(),
    listAllCommittees(),
    listEditions({ q: "", page: 1, pageSize: 200 }),
    listMacroevents(),
    listAllTerms(),
    personNames(context.sources.map((source) => source.personId)),
  ]);
  const macroIds = new Set(macroevents.map((event) => event.id));
  // Una edición de macroevento cuenta si cae en un semestre actual o futuro.
  const today = todayKey();
  const openTerms = terms.filter((term) => term.endsOn >= today);
  const eligibleEditions = editions.rows.filter((edition) => {
    const day = dayKeyFor(edition.startsAt);
    return (
      macroIds.has(edition.eventId) &&
      openTerms.some((term) => term.startsOn <= day && term.endsOn >= day)
    );
  });
  return (
    <InventoryFrame active="logistica" managerRole={context.managerRole} query={query}>
      <DirectorForm committees={committees} editions={eligibleEditions} members={members} />
      <section aria-labelledby="permisos" className="flex flex-col gap-3">
        <h2 id="permisos" className="titulo-seccion">
          {t("T-4343")}
        </h2>
        <WorkTable
          caption={t("T-4343")}
          columns={[
            { key: "persona", label: t("T-4347") },
            { key: "frente", label: t("T-4348") },
            { key: "estado", label: t("T-4362") },
            { key: "accion", label: t("T-4343") },
          ]}
          rows={context.sources.map((source) => ({
            id: `${source.kind}:${source.id}`,
            cells: {
              persona: names.get(source.personId) ?? "",
              frente: source.label,
              estado: (
                <Badge tone={source.granted ? "success" : "neutral"} className="whitespace-nowrap">
                  {t(source.granted ? "T-4359" : "T-4360")}
                </Badge>
              ),
              accion: <GrantForm source={source} personName={names.get(source.personId) ?? ""} />,
            },
          }))}
          empty={<EmptyState title={t("T-4394")} />}
        />
      </section>
    </InventoryFrame>
  );
}

function GrantForm({
  source,
  personName,
}: {
  source: InventoryContext["sources"][number];
  personName: string;
}) {
  const label = t(source.granted ? "T-4345" : "T-4344");
  return (
    <form action={grantAction}>
      <HiddenFields
        values={{ sourceKind: source.kind, sourceId: source.id, enabled: String(!source.granted) }}
      />
      <Button
        type="submit"
        variant={source.granted ? "secondary" : "primary"}
        area="operation"
        size="compact"
        aria-label={`${label} · ${personName} · ${source.label}`}
      >
        {label}
      </Button>
    </form>
  );
}

function DirectorForm({
  committees,
  editions,
  members,
}: {
  committees: Awaited<ReturnType<typeof listAllCommittees>>;
  editions: Awaited<ReturnType<typeof listEditions>>["rows"];
  members: ActiveMemberRef[];
}) {
  return (
    <Surface as="section" aria-labelledby="directores" className="flex flex-col gap-4 p-5">
      <h2 id="directores" className="titulo-seccion">
        {t("T-4346")}
      </h2>
      <form action={directorAction} className="grid gap-3 md:grid-cols-2">
        <Field id="director-frente" label={t("T-4348")}>
          <Select id="director-frente" name="scope" required defaultValue="">
            <option value="" disabled>
              {t("T-4348")}
            </option>
            {committees
              .filter((committee) => committee.status !== "INACTIVE")
              .map((committee) => (
                <option key={committee.id} value={`COMMITTEE:${committee.id}`}>
                  {committee.name}
                </option>
              ))}
            {editions.map((edition) => (
              <option key={edition.id} value={`MACROEVENT:${edition.id}`}>
                {editionLabel(edition)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="director-persona" label={t("T-4347")}>
          <Select id="director-persona" name="personId" required defaultValue="">
            <option value="" disabled>
              {t("T-4347")}
            </option>
            {members
              .filter((member) => !member.anonymized)
              .map((member) => (
                <option key={member.personId} value={member.personId}>
                  {member.fullName}
                </option>
              ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input name="coDirector" type="checkbox" />
          {t("T-4349")}
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="submit" name="assigned" value="true" area="operation">
            {t("T-4395")}
          </Button>
          <Button type="submit" name="assigned" value="false" variant="secondary" area="operation">
            {t("T-4396")}
          </Button>
        </div>
      </form>
    </Surface>
  );
}
