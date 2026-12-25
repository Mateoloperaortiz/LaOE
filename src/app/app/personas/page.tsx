import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { roleInCommittee } from "@/app/_lib/person-labels";
import { loadCardDetails } from "@/app/_reads/card-details";
import { requireActor } from "@/modules/identity";
import { appointmentLabel, listDirectory, listInternalCommittees } from "@/modules/people";
import { t } from "@/shared/copy";
import { pageCount } from "@/shared/lib/pages";
import { EmptyMessage } from "../_ui/EmptyMessage";
import { PersonCard } from "../_ui/PersonCard";
import { DirectoryFilter } from "./_ui/DirectoryFilter";
import { Pagination } from "./_ui/Pagination";

// Directorio de Mi OE: la foto va solo con consentimiento, y nunca salen correos.

export const metadata: Metadata = { title: t("T-070") };

const PAGE_SIZE = 24;

export default async function PeopleDirectoryPage({ searchParams }: PageProps<"/app/personas">) {
  await requireActor("/app/personas");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const committeeId = typeof params.comite === "string" ? params.comite : "";
  const hrefFor = (page: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (committeeId) query.set("comite", committeeId);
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
    redirect(hrefFor(1));
  const [directory, committees] = await Promise.all([
    listDirectory({ q, committeeId: committeeId || null, page, pageSize: PAGE_SIZE }),
    listInternalCommittees(),
  ]);
  const pages = pageCount(directory.total, PAGE_SIZE);
  if (page > pages) redirect(hrefFor(pages));
  const detailsOf = await loadCardDetails(
    directory.rows.map((entry) => entry.personId),
    directory.term?.id ?? null,
  );
  const noResults = q || committeeId ? t("T-371") : t("T-1679");
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-display-lg">{t("T-070")}</h1>
      <DirectoryFilter q={q} committeeId={committeeId} committees={committees} />
      <output className="text-sm text-tinta-suave">{t("T-1678", { n: directory.total })}</output>
      {directory.rows.length === 0 ? (
        <EmptyMessage
          text={directory.term ? noResults : t("T-1688")}
          element="asterisco"
          color="text-oe-navy"
        />
      ) : (
        <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {directory.rows.map((entry) => (
            <li key={entry.personId}>
              <PersonCard
                name={entry.fullName}
                photoId={entry.photoAssetId}
                status={entry.status}
                committees={entry.committees.map((item) => roleInCommittee(item, item.name))}
                appointments={entry.appointments.map(appointmentLabel)}
                {...detailsOf(entry.personId)}
              />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pages={pages} hrefFor={hrefFor} />
    </div>
  );
}
