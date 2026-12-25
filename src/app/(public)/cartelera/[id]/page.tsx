import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { excerpt, getPublicAnnouncement } from "@/modules/content";
import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { isGeneratedId } from "@/shared/lib/record-id";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";

async function loadAnnouncement(id: string) {
  return isGeneratedId(id) ? getPublicAnnouncement(id) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/cartelera/[id]">): Promise<Metadata> {
  const { id } = await params;
  const announcement = await loadAnnouncement(id);
  if (!announcement) {
    return {};
  }
  return pageMetadata({
    title: announcement.title,
    description: excerpt(announcement.body, 160),
    path: `/cartelera/${announcement.id}`,
  });
}

export default async function AnnouncementPage({ params }: PageProps<"/cartelera/[id]">) {
  const { id } = await params;
  const announcement = await loadAnnouncement(id);
  if (!announcement) {
    notFound();
  }
  return (
    <article>
      <Afiche
        variant="navy"
        eyebrow={
          <span>
            {t("T-313", { fecha: formatDate(announcement.publishedAt) })}
            {announcement.pinned ? ` · ${t("T-303")}` : null}
          </span>
        }
        title={announcement.title}
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
        <Markdown source={announcement.body} />
        <Link href="/cartelera" className="boton-secundario self-start">
          {t("T-316")}
        </Link>
      </div>
    </article>
  );
}
