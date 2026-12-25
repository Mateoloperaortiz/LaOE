import { getEnv } from "@/env";
import { excerpt } from "@/modules/content";
import { buildIcs, listPublicEditionsForIcs } from "@/modules/events";
import { t } from "@/shared/copy";

// Calendario público (06-mapa-del-sitio.md): las ediciones publicadas de los eventos públicos.

export const dynamic = "force-dynamic";

export async function GET() {
  const base = getEnv().APP_URL.replace(/\/$/, "");
  const host = new URL(base).host;
  const editions = await listPublicEditionsForIcs();
  const body = buildIcs({
    name: t("T-322"),
    prodId: "-//Organizacion Estudiantil EAFIT//Casa digital//ES",
    events: editions.map((edition) => {
      const description = excerpt(edition.description, 500);
      return {
        uid: `${edition.id}@${host}`,
        summary: `${edition.event.name} · ${edition.name}`,
        ...(description ? { description } : {}),
        ...(edition.location ? { location: edition.location } : {}),
        url: `${base}/eventos/${edition.event.slug}/${edition.slug}`,
        start: edition.startsAt,
        end: edition.endsAt,
        stamp: edition.updatedAt,
      };
    }),
  });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="oe.ics"',
      "cache-control": "public, max-age=3600",
    },
  });
}
