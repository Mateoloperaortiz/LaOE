import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { listMemberAnnouncements } from "@/modules/content";
import { requireActor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { AnnouncementList } from "../_ui/AnnouncementList";
import { EmptyMessage } from "../_ui/EmptyMessage";

export const metadata: Metadata = { title: t("T-301") };
const PAGE_SIZE = 12;

export default async function MemberAnnouncementsPage({
  searchParams,
}: PageProps<"/app/cartelera">) {
  await requireActor("/app/cartelera");
  const requested = Number(single((await searchParams).pagina));
  const page = Number.isInteger(requested) && requested > 0 && requested <= 100000 ? requested : 1;
  const rows = await listMemberAnnouncements(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  const [previous, next] = tList("T-258");
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="titulo-pantalla">{t("T-301")}</h1>
      {rows.length ? (
        <AnnouncementList announcements={rows.slice(0, PAGE_SIZE)} />
      ) : (
        <EmptyMessage text={t("T-5308")} />
      )}
      {page > 1 || rows.length > PAGE_SIZE ? (
        <nav className="flex justify-between gap-4" aria-label={t("T-301")}>
          {page > 1 ? (
            <Link className="boton-secundario" href={`/app/cartelera?pagina=${page - 1}`}>
              {previous}
            </Link>
          ) : null}
          {rows.length > PAGE_SIZE ? (
            <Link className="boton-secundario ml-auto" href={`/app/cartelera?pagina=${page + 1}`}>
              {next}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
