import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { excerpt } from "@/modules/content";
import { getPublishedCommittee, isCommitteeSlug } from "@/modules/people";
import { CommitteeLogo } from "@/shared/brand";
import { t } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowLeftIcon } from "@/shared/ui/icons/ArrowLeftIcon";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";
import { Notice } from "../../_ui/Notice";

// El roster nunca se muestra (ADR-014).

async function loadCommittee(slug: string) {
  return isCommitteeSlug(slug) ? getPublishedCommittee(slug) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/comites/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const committee = await loadCommittee(slug);
  if (!committee) {
    return {};
  }
  return pageMetadata({
    title: committee.name,
    description: excerpt(committee.presentation ?? "", 160),
    path: `/comites/${committee.slug}`,
  });
}

export default async function CommitteePage({ params }: PageProps<"/comites/[slug]">) {
  const { slug } = await params;
  const committee = await loadCommittee(slug);
  if (!committee) {
    notFound();
  }
  const presentation = committee.presentation?.trim() ?? "";
  return (
    <>
      <Afiche
        variant="navy"
        eyebrow={
          <Link href="/comites" className="portal-regreso">
            <ArrowLeftIcon /> {t("T-309")}
          </Link>
        }
        title={committee.name}
        visual={
          committee.logoKey ? (
            <div className="portal-afiche-logo">
              <CommitteeLogo slug={committee.logoKey} name={committee.name} size={150} />
            </div>
          ) : null
        }
      >
        {committee.contactUrl ? (
          <div className="portal-afiche-acciones">
            <a
              href={committee.contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="boton-calido"
            >
              {t("T-024")}
            </a>
          </div>
        ) : null}
      </Afiche>
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        {presentation ? <Markdown source={presentation} /> : <Notice>{t("T-310")}</Notice>}
      </div>
    </>
  );
}
