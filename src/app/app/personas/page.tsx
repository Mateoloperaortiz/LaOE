import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireActor } from "@/modules/identity";
import { appointmentLabel, listDirectory, listInternalCommittees } from "@/modules/people";
import { t } from "@/shared/copy";
import { cargoEnComite, PersonaTarjeta } from "../_ui/PersonaTarjeta";
import { Vacio } from "../_ui/Vacio";
import { DirectoryFilter } from "./_ui/DirectoryFilter";
import { loadCardDetails } from "./_ui/load-card-details";
import { Pagination } from "./_ui/Pagination";

// Directorio de Mi OE: la foto va solo con consentimiento, y nunca salen correos.

export const metadata: Metadata = { title: t("T-070") };

const PAGE_SIZE = 24;

export default async function PersonasPage({ searchParams }: PageProps<"/app/personas">) {
  await requireActor("/app/personas");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const comite = typeof params.comite === "string" ? params.comite : "";
  const link = (page: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (comite) query.set("comite", comite);
    if (page > 1) query.set("pagina", String(page));
    const qs = query.toString();
    return `/app/personas${qs ? `?${qs}` : ""}`;
  };
  const page = Number(params.pagina ?? "1");
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE)
  )
    redirect(link(1));
  const [directory, committees] = await Promise.all([
    listDirectory({ q, committeeId: comite || null, page, pageSize: PAGE_SIZE }),
    listInternalCommittees(),
  ]);
  const pages = Math.max(1, Math.ceil(directory.total / PAGE_SIZE));
  if (page > pages) redirect(link(pages));
  const detailsOf = await loadCardDetails(
    directory.rows.map((entry) => entry.personId),
    directory.term?.id ?? null,
  );
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-display-lg">{t("T-070")}</h1>
      <DirectoryFilter q={q} committeeId={comite} committees={committees} />
      <output className="text-sm text-tinta-suave">{t("T-1678", { n: directory.total })}</output>
      {directory.rows.length === 0 ? (
        <Vacio
          texto={!directory.term ? t("T-1688") : q || comite ? t("T-371") : t("T-1679")}
          elemento="asterisco"
          color="text-oe-navy"
        />
      ) : (
        <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {directory.rows.map((entry) => (
            <li key={entry.personId}>
              <PersonaTarjeta
                nombre={entry.fullName}
                fotoId={entry.photoAssetId}
                estado={entry.status}
                comites={entry.committees.map((item) => cargoEnComite(item, item.name))}
                cargos={entry.appointments.map(appointmentLabel)}
                {...detailsOf(entry.personId)}
              />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pages={pages} href={link} />
    </div>
  );
}
