import { notFound } from "next/navigation";
import { requireInventoryAccess } from "@/app/_authz/inventory";
import { single, withQuery } from "@/app/_lib/search";
import { requireAdminActor } from "@/modules/identity";
import { getIncidentForReview, readCatalog } from "@/modules/inventory";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { buttonClass } from "@/shared/ui/Button";
import { SplitView } from "@/shared/ui/SplitView";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";
import { ItemPanel, modeLabel, NewItemPanel } from "./_ui/ItemPanels";
import { InventarioMarco } from "./_ui/Marco";
import { ReferredIncident } from "./_ui/ReferredIncident";

// Los materiales de la OE (ADR-150, ADR-191): la tabla de trabajo a la izquierda y el material
// abierto, o el alta de uno nuevo, a la derecha. Solo la VP administrativa vigente entra. ADMIN
// llega aquí únicamente con una novedad remitida, que se lee aparte.

export default async function InventarioMaterialesPage({
  searchParams,
}: PageProps<"/admin/inventario">) {
  const query = await searchParams;
  const incidencia = single(query.incidencia);
  const persona = single(query.persona);
  if (incidencia || persona) {
    await requireAdminActor("/admin/inventario");
    if (!incidencia || !persona) notFound();
    const incident = await getIncidentForReview(incidencia, persona);
    if (!incident || incident.status !== "REFERRED") notFound();
    return <ReferredIncident incident={incident} />;
  }

  const { context } = await requireInventoryAccess("/admin/inventario", "MANAGE");
  const items = await readCatalog();
  const selected = items.find((item) => item.id === single(query.material));
  const creating = !selected && single(query.nuevo) === "1";

  return (
    <InventarioMarco
      active="materiales"
      managerRole={context.managerRole}
      query={query}
      actions={
        <Link href="/admin/inventario?nuevo=1" className={buttonClass({ area: "operacion" })}>
          {t("T-4333")}
        </Link>
      }
    >
      <SplitView
        list={
          <WorkTable
            caption={t("T-4332")}
            columns={[
              { key: "material", label: t("T-4308") },
              { key: "seguimiento", label: t("T-4335") },
              { key: "existencias", label: t("T-4310"), numeric: true },
              { key: "revision", label: t("T-4399"), numeric: true },
              { key: "lugar", label: t("T-4311") },
              { key: "estado", label: t("T-4362") },
            ]}
            rows={items.map((item) => ({
              id: item.id,
              current: item.id === selected?.id,
              cells: {
                material: (
                  <Link
                    href={withQuery("/admin/inventario", { material: item.id })}
                    scroll={false}
                    className="font-semibold text-tinta no-underline hover:underline"
                  >
                    {item.name}
                  </Link>
                ),
                seguimiento: modeLabel(item.mode),
                existencias: item.total,
                revision: item.quarantined,
                lugar: `${item.location} · ${item.box}`,
                estado: (
                  <Badge tone={item.active ? "exito" : "neutral"} className="whitespace-nowrap">
                    {t(item.active ? "T-4392" : "T-4391")}
                  </Badge>
                ),
              },
            }))}
            empty={<EmptyState title={t("T-4358")} description={t("T-4385")} />}
          />
        }
        detail={selected ? <ItemPanel item={selected} /> : creating ? <NewItemPanel /> : null}
      />
    </InventarioMarco>
  );
}
