import { MediaImage } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { Cartel, type CartelVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { CardLink } from "./EnlaceTarjeta";
import type { EventWithCover } from "./eventos";

type Props = {
  event: EventWithCover;
  nextEdition: PublicEdition | null;
  variant: CartelVariant;
  level: "h2" | "h3";
};

export function EventCard({ event, nextEdition, variant, level }: Props) {
  const eyebrow = nextEdition ? `${t("T-311")} · ${formatDate(nextEdition.startsAt)}` : t("T-021");
  const Heading = level;
  const link = <CardLink href={`/eventos/${event.slug}`}>{event.name}</CardLink>;
  if (event.cover) {
    return (
      <article className="relative flex flex-col gap-3">
        <MediaImage
          asset={event.cover}
          alt={t("T-315", { título: event.name })}
          sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
          className="aspect-video w-full rounded-[var(--radius-cartel)] border border-borde object-cover"
        />
        <p className="eyebrow text-tinta-suave">{eyebrow}</p>
        <Heading className="text-display-md">{link}</Heading>
        {event.summary ? <p className="max-w-prose">{event.summary}</p> : null}
      </article>
    );
  }
  return (
    <Cartel
      className={nextEdition ? "portal-poster" : "portal-poster portal-poster-compacto"}
      variant={variant}
      level={level}
      eyebrow={
        <span className="flex items-start justify-between gap-2">
          {eyebrow}
          <ArrowRightIcon size={18} />
        </span>
      }
      title={link}
      subtitle={event.summary}
    />
  );
}
