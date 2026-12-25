import { excerpt, getPublicAnnouncement } from "@/modules/content";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/shared/brand/og";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { isGeneratedId } from "@/shared/lib/record-id";
import { recordImage } from "../../_ui/og";

// Lee la base: nunca se prerrenderiza (ADR-033).
export const dynamic = "force-dynamic";

export const alt = t("T-314", { título: t("T-301") });
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const announcement = isGeneratedId(id) ? await getPublicAnnouncement(id) : null;
  return recordImage(
    announcement && {
      key: announcement.id,
      eyebrow: `${t("T-301")} · ${formatDate(announcement.publishedAt)}`,
      title: announcement.title,
      subtitle: excerpt(announcement.body, 140),
    },
  );
}
