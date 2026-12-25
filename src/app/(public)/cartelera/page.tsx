import type { Metadata } from "next";
import { listPublicAnnouncements } from "@/modules/content";
import { t } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { Afiche } from "../_ui/Afiche";
import { AnnouncementGrid } from "../_ui/AnnouncementGrid";
import { findOpenAdmission } from "../_ui/open-admission";
import { PortalClosing } from "../_ui/PortalClosing";

export const metadata: Metadata = pageMetadata({
  title: t("T-301"),
  description: t("T-007"),
  path: "/cartelera",
});

export default async function AnnouncementsPage() {
  const [announcements, admission] = await Promise.all([
    listPublicAnnouncements(60),
    findOpenAdmission(),
  ]);
  return (
    <>
      <Afiche variant="amarillo" title={t("T-301")} />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <AnnouncementGrid announcements={announcements} level="h2" />
      </div>
      <PortalClosing admission={admission} />
    </>
  );
}
