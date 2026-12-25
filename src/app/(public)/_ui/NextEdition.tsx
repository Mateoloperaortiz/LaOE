import { BarSection } from "@/app/_ui/BarSection";
import { MediaImage, type MediaRef } from "@/modules/content";
import type { PublicEdition } from "@/modules/events";
import { Cartel } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { CardLink } from "./CardLink";
import { EditionWhenWhere } from "./EditionWhenWhere";
import { editionPath } from "./event-covers";

/** La próxima edición pública en el inicio: con su portada o, si no tiene, como cartel. */
export function NextEdition({
  edition,
  cover,
}: {
  edition: PublicEdition;
  cover: MediaRef | null;
}) {
  const link = <CardLink href={editionPath(edition)}>{edition.name}</CardLink>;
  return (
    <BarSection id="proximo" color="naranja" title={t("T-008")} gap={8}>
      {cover ? (
        <article className="relative grid gap-6 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-4 textura-granito sm:grid-cols-2 sm:p-6">
          <MediaImage
            asset={cover}
            alt={t("T-315", { título: edition.name })}
            sizes="(min-width: 640px) 50vw, 100vw"
            className="aspect-video w-full rounded-[var(--radius-cartel)] object-cover"
          />
          <div className="portal-proximo flex flex-col gap-3">
            <p className="eyebrow text-tinta-suave">{edition.event.name}</p>
            <h3 className="text-display-md">{link}</h3>
            <p className="font-semibold">{formatDateRange(edition.startsAt, edition.endsAt)}</p>
            {edition.location ? <p>{edition.location}</p> : null}
          </div>
        </article>
      ) : (
        <Cartel
          className="portal-proximo"
          variant="amarillo"
          level="h3"
          eyebrow={edition.event.name}
          title={link}
          isotype={false}
        >
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
            <EditionWhenWhere
              edition={edition}
              labelClass="eyebrow text-xs"
              dateClass="font-semibold"
            />
          </dl>
        </Cartel>
      )}
    </BarSection>
  );
}
