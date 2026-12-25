import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { readAnnouncement } from "@/app/_authz/creative";
import { getActor, requireActor } from "@/modules/identity";
import { listCommitteesByIds } from "@/modules/people";
import { BarraTitulo, Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { isGeneratedId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";

// Un anuncio de miembros o de comité dentro de Mi OE (ADR-038): la URL que abre su push.

const loadAnnouncement = cache(async (id: string) =>
  isGeneratedId(id) ? readAnnouncement(await getActor(), id) : null,
);

export async function generateMetadata({
  params,
}: PageProps<"/app/cartelera/[id]">): Promise<Metadata> {
  const { id } = await params;
  const announcement = await loadAnnouncement(id);
  return announcement ? { title: announcement.title } : {};
}

export default async function MemberAnnouncementPage({ params }: PageProps<"/app/cartelera/[id]">) {
  const { id } = await params;
  await requireActor(`/app/cartelera/${id}`);
  const announcement = await loadAnnouncement(id);
  if (!announcement) {
    notFound();
  }
  const [committee] = announcement.committeeId
    ? await listCommitteesByIds([announcement.committeeId])
    : [];
  return (
    <article className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow">
          {t("T-313", { fecha: formatDate(announcement.publishedAt) })}
        </span>
        {announcement.pinned ? <Insignia background="amarillo">{t("T-303")}</Insignia> : null}
        {announcement.audience === "MEMBERS" ? (
          <Insignia background="sky">{t("T-380")}</Insignia>
        ) : null}
        {committee ? (
          <Link href={`/app/comites/${committee.slug}`} className="no-underline">
            <Insignia background="navy">{committee.name}</Insignia>
          </Link>
        ) : null}
      </div>
      <BarraTitulo level="h1" color="naranja" className="self-start">
        {announcement.title}
      </BarraTitulo>
      {announcement.creativeApprovalId ? (
        <>
          {announcement.body && (
            <p className="whitespace-pre-wrap break-words">{announcement.body}</p>
          )}
          <a
            href={`/api/piezas/${announcement.creativeApprovalId}`}
            download
            className="boton-primario self-start"
          >
            {tList("T-5182")[3]}
          </a>
        </>
      ) : (
        <Markdown source={announcement.body} />
      )}
      <Link href="/app" className="boton-secundario self-start">
        {t("T-1094")}
      </Link>
    </article>
  );
}
