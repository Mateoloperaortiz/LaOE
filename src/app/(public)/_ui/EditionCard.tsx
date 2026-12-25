import type { PublicEdition } from "@/modules/events";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { CardLink } from "./CardLink";
import { EditionWhenWhere } from "./EditionWhenWhere";
import { editionPath, isPastEdition } from "./event-covers";

/** Si la edición ya pasó o está por venir. */
export function EditionStatus({ past }: { past: boolean }) {
  return (
    <Insignia background={past ? "paper" : "amarillo"}>{past ? t("T-312") : t("T-311")}</Insignia>
  );
}

export function EditionCard({ edition, now }: { edition: PublicEdition; now: Date }) {
  return (
    <article className="relative flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo-suave p-5 textura-granito transition-colors hover:bg-fondo-alterno">
      <div className="flex flex-wrap items-center gap-2">
        <EditionStatus past={isPastEdition(edition, now)} />
      </div>
      <h3 className="text-titulo-lg">
        <CardLink href={editionPath(edition)}>{edition.name}</CardLink>
      </h3>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <EditionWhenWhere edition={edition} labelClass="eyebrow text-xs text-tinta-suave" />
      </dl>
    </article>
  );
}
