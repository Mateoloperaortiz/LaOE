import type { Metadata } from "next";
import { listPublicAnnouncements } from "@/modules/content";
import { t } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { Afiche } from "../_ui/Afiche";
import { AnnouncementGrid } from "../_ui/AnnouncementGrid";
import { findOpenAdmission, PortalCierre } from "../_ui/PortalCierre";

export const metadata: Metadata = paginaMetadata({
  title: t("T-301"),
  description: t("T-007"),
  path: "/cartelera",
});

// Cartelera pública: anuncios publicados con audiencia pública, fijados primero (ADR-015).
export default async function CarteleraPage() {
  const [anuncios, admision] = await Promise.all([
    listPublicAnnouncements(60),
    findOpenAdmission(),
  ]);
  return (
    <>
      <Afiche variante="amarillo" titulo={t("T-301")} />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <AnnouncementGrid anuncios={anuncios} nivel="h2" />
      </div>
      <PortalCierre admision={admision} />
    </>
  );
}
