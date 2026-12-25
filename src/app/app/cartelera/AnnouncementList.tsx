import { excerpt, type MemberAnnouncement } from "@/modules/content";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function AnnouncementList({ announcements }: { announcements: MemberAnnouncement[] }) {
  return (
    <ul className="grid list-none gap-3 p-0">
      {announcements.map((anuncio) => (
        <li
          key={anuncio.id}
          className="rounded-tarjeta bg-superficie border border-superficie-borde hover:border-titulo"
        >
          <Link
            aria-labelledby={`anuncio-${anuncio.id}`}
            href={`/app/cartelera/${anuncio.id}`}
            className="flex flex-col gap-2 p-4 no-underline"
          >
            <span id={`anuncio-${anuncio.id}`} className="titulo-tarjeta">
              {anuncio.title}
            </span>
            <span className="text-secundario text-tinta">{excerpt(anuncio.body, 160)}</span>
            <span className="text-sm text-tinta-secundaria">
              {[
                anuncio.pinned ? t("T-303") : null,
                anuncio.audience === "MEMBERS" ? t("T-380") : null,
                t("T-313", { fecha: formatDate(anuncio.publishedAt) }),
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
