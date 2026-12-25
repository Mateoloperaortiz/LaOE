import { requireInventoryAccess } from "@/app/_authz/inventory";
import { single, withQuery } from "@/app/_lib/search";
import { listIncidents } from "@/modules/inventory";
import { t, tLabels } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { Field, TextArea } from "@/shared/ui/Field";
import { SplitView } from "@/shared/ui/SplitView";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";
import { InventarioMarco } from "../_ui/Marco";
import { INVENTORY_PATHS } from "../_ui/tabs";
import { manageIncidentAction, referIncidentAction } from "../actions";

// Las novedades de los préstamos (ADR-150): quién sacó qué, la nota y la gestión de la VP. La VP
// gestiona antes de remitir; remitir abre una tarea de ADMIN y no registra un llamado de atención.

export default async function InventarioNovedadesPage({
  searchParams,
}: PageProps<"/admin/inventario/novedades">) {
  const { session, context } = await requireInventoryAccess(
    "/admin/inventario/novedades",
    "MANAGE",
  );
  const [query, incidents] = await Promise.all([searchParams, listIncidents(session.personId)]);
  const selected = incidents.find((row) => row.id === single(query.novedad));

  return (
    <InventarioMarco active="novedades" managerRole={context.managerRole} query={query}>
      <SplitView
        list={
          <WorkTable
            caption={t("T-4352")}
            columns={[
              { key: "persona", label: t("T-4347") },
              { key: "frente", label: t("T-4348") },
              { key: "fecha", label: t("T-4305") },
              { key: "estado", label: t("T-4362") },
            ]}
            rows={incidents.map((row) => ({
              id: row.id,
              current: row.id === selected?.id,
              cells: {
                persona: (
                  <Link
                    href={withQuery(INVENTORY_PATHS.novedades, { novedad: row.id })}
                    scroll={false}
                    className="font-semibold text-tinta no-underline hover:underline"
                  >
                    {row.personName}
                  </Link>
                ),
                frente: row.scopeLabel,
                fecha: formatDateTime(row.createdAt),
                estado: <IncidentBadge status={row.status} />,
              },
            }))}
            empty={<EmptyState title={t("T-4398")} />}
          />
        }
        detail={selected ? <IncidentPanel incident={selected} /> : null}
      />
    </InventarioMarco>
  );
}

type Incident = Awaited<ReturnType<typeof listIncidents>>[number];

function IncidentBadge({ status }: { status: Incident["status"] }) {
  const tone = { OPEN: "aviso", RESOLVED: "exito", REFERRED: "info" } as const;
  const labels = tLabels("T-4403", ["OPEN", "RESOLVED", "REFERRED"] as const);
  return (
    <Badge tone={tone[status]} className="whitespace-nowrap">
      {labels[status]}
    </Badge>
  );
}

function IncidentPanel({ incident }: { incident: Incident }) {
  const referable = incident.status !== "REFERRED";
  return (
    <DetailPanel
      title={`${incident.personName} · ${incident.scopeLabel}`}
      eyebrow={<IncidentBadge status={incident.status} />}
      closeHref={INVENTORY_PATHS.novedades}
      closeLabel={t("T-4407")}
    >
      <p className="text-sm text-tinta-secundaria">
        <time dateTime={incident.createdAt.toISOString()}>
          {formatDateTime(incident.createdAt)}
        </time>
      </p>
      <p>{incident.note}</p>
      <form action={manageIncidentAction} className="flex flex-col gap-3">
        <input name="incidentId" type="hidden" value={incident.id} />
        <Field id="novedad-gestion" label={t("T-4353")}>
          <TextArea
            id="novedad-gestion"
            name="management"
            minLength={5}
            maxLength={3000}
            required
            rows={4}
            defaultValue={incident.management}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="intent" value="save" area="operacion">
            {t("T-4342")}
          </Button>
          {referable ? (
            <Button
              type="submit"
              name="intent"
              value="resolve"
              variant="secundaria"
              area="operacion"
            >
              {t("T-4355")}
            </Button>
          ) : null}
        </div>
      </form>
      {referable ? (
        <form action={referIncidentAction} className="flex flex-col gap-2">
          <input name="incidentId" type="hidden" value={incident.id} />
          <p className="text-sm text-tinta-secundaria">{t("T-4402")}</p>
          <Button
            type="submit"
            variant="secundaria"
            area="operacion"
            disabled={!incident.management.trim()}
            className="self-start"
          >
            {t("T-4356")}
          </Button>
        </form>
      ) : null}
    </DetailPanel>
  );
}
