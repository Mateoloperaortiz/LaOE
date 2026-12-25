import { excerpt } from "@/modules/content";
import { getPublishedCommittee, isCommitteeSlug } from "@/modules/people";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { recordImage } from "../../_ui/og";

// Lee la base: nunca se prerrenderiza (ADR-033).
export const dynamic = "force-dynamic";

export const alt = t("T-314", { título: t("T-309") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const committee = isCommitteeSlug(slug) ? await getPublishedCommittee(slug) : null;
  return recordImage(
    committee && {
      key: committee.slug,
      eyebrow: t("T-309"),
      title: committee.name,
      subtitle: excerpt(committee.presentation ?? "", 140),
    },
  );
}
