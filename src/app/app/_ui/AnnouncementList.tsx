import { excerpt, type MemberAnnouncement } from "@/modules/content";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function AnnouncementList({ announcements }: { announcements: MemberAnnouncement[] }) {
  return (
    <ul className="grid list-none gap-3 p-0">
      {announcements.map((announcement) => (
        <li
          key={announcement.id}
          className="rounded-tarjeta bg-superficie border border-superficie-borde hover:border-titulo"
        >
          <Link
            aria-labelledby={`anuncio-${announcement.id}`}
            href={`/app/cartelera/${announcement.id}`}
            className="flex flex-col gap-2 p-4 no-underline"
          >
            <span id={`anuncio-${announcement.id}`} className="titulo-tarjeta">
              {announcement.title}
            </span>
            <span className="text-secundario text-tinta">{excerpt(announcement.body, 160)}</span>
            <span className="text-sm text-tinta-secundaria">
              {[
                announcement.pinned ? t("T-303") : null,
                announcement.audience === "MEMBERS" ? t("T-380") : null,
                t("T-313", { fecha: formatDate(announcement.publishedAt) }),
              ]
                .filter((part) => part)
                .join(" · ")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
