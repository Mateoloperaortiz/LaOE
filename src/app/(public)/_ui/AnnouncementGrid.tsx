import { excerpt, type PublicAnnouncement } from "@/modules/content";
import { Cartel, type CartelVariant, Elemento, feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { CardLink } from "./EnlaceTarjeta";

type Props = {
  announcement: PublicAnnouncement;
  variant: CartelVariant;
  level: "h2" | "h3";
};

function AnnouncementCard({ announcement, variant, level }: Props) {
  return (
    <Cartel
      className="portal-poster"
      variant={variant}
      level={level}
      isotype={false}
      eyebrow={
        <>
          {t("T-313", { fecha: formatDate(announcement.publishedAt) })}
          {announcement.pinned ? ` · ${t("T-303")}` : null}
        </>
      }
      title={<CardLink href={`/cartelera/${announcement.id}`}>{announcement.title}</CardLink>}
      subtitle={excerpt(announcement.body, 180)}
    />
  );
}

/** Los anuncios como carteles; `colorOffset` corre el turno de colores cuando otra franja ya usó el primero. */
export function AnnouncementGrid({
  announcements,
  colorOffset = 0,
  level = "h3",
}: {
  announcements: PublicAnnouncement[];
  colorOffset?: number;
  level?: "h2" | "h3";
}) {
  if (announcements.length === 0) {
    return (
      <div className="portal-sin-anuncios">
        <Elemento kind="asterisco" className="size-12 shrink-0 text-titulo" />
        <p>{t("T-302")}</p>
      </div>
    );
  }
  return (
    <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {announcements.map((announcement, index) => (
        <li key={announcement.id}>
          <AnnouncementCard
            announcement={announcement}
            variant={feedVariant(index + colorOffset)}
            level={level}
          />
        </li>
      ))}
    </ul>
  );
}
