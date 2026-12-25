import { excerpt } from "@/modules/content";
import { getPublishedCommittee } from "@/modules/people";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { recordImage } from "../../_ui/og";
import { isCommitteeSlug } from "../../_ui/slug";

// Lee la base: nunca se prerrenderiza (ADR-033).
export const dynamic = "force-dynamic";

export const alt = t("T-314", { título: t("T-309") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const comite = isCommitteeSlug(slug) ? await getPublishedCommittee(slug) : null;
  return recordImage(
    comite && {
      key: comite.slug,
      eyebrow: t("T-309"),
      titulo: comite.name,
      subtitulo: excerpt(comite.presentation ?? "", 140),
    },
  );
}
