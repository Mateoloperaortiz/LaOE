import type { MetadataRoute } from "next";
import { getEnv } from "@/env";
import { listPublicAnnouncements, listPublishedPublicPages } from "@/modules/content";
import { listPublicEditionsForIcs, listPublishedEvents } from "@/modules/events";
import { listPublishedCommittees } from "@/modules/people";

// sitemap.xml (ADR-033): solo lo publicado con audiencia pública. Lee la base: se fuerza dinámico.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getEnv().APP_URL.replace(/\/$/, "");
  const [pages, announcements, events, editions, committees] = await Promise.all([
    listPublishedPublicPages(),
    listPublicAnnouncements(500),
    listPublishedEvents(),
    listPublicEditionsForIcs(),
    listPublishedCommittees(),
  ]);
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/cartelera`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/eventos`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/comites`, changeFrequency: "monthly", priority: 0.7 },
  ];
  for (const page of pages) {
    entries.push({
      url: `${base}/${page.slug}`,
      lastModified: page.updatedAt,
      changeFrequency: "monthly",
      priority: 0.8,
    });
  }
  for (const announcement of announcements) {
    entries.push({
      url: `${base}/cartelera/${announcement.id}`,
      lastModified: announcement.publishedAt,
      changeFrequency: "monthly",
      priority: 0.5,
    });
  }
  for (const event of events) {
    entries.push({
      url: `${base}/eventos/${event.slug}`,
      changeFrequency: "monthly",
      priority: 0.8,
    });
  }
  for (const edition of editions) {
    entries.push({
      url: `${base}/eventos/${edition.event.slug}/${edition.slug}`,
      lastModified: edition.updatedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }
  for (const committee of committees) {
    entries.push({
      url: `${base}/comites/${committee.slug}`,
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }
  return entries;
}
