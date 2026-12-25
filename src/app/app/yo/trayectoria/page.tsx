import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { linkedInAddUrl, listTrajectory } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { siteUrl } from "@/shared/lib/site-url";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { PageHeader } from "../../_ui/PageHeader";
import { Section } from "../../_ui/Section";
import { publishAction, revokeAction } from "./actions";

// La trayectoria verificable (ADR-171): lo que la persona hizo en la OE, del semestre más reciente al
// más viejo. Nada se publica por defecto: cada elemento se publica o se deja de publicar por separado.

export const metadata: Metadata = { title: tList("T-4947")[0] };

export default async function TrajectoryPage({ searchParams }: PageProps<"/app/yo/trayectoria">) {
  const actor = await requireActor("/app/yo/trayectoria");
  const error = single((await searchParams).error);
  const items = await listTrajectory(actor.personId);
  const [title, intro, emptyText] = tList("T-4947");
  const terms = [...new Set(items.map((item) => item.termCode))];
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title={title} intro={intro} />
      <ErrorNotice>{error}</ErrorNotice>
      {items.length === 0 ? <p className="text-tinta-secundaria">{emptyText}</p> : null}
      {terms.map((term) => (
        <Section key={term} id={`semestre-${term}`} title={term}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {items
              .filter((item) => item.termCode === term)
              .map((item) => (
                <TrajectoryEntry key={`${item.kind}-${item.sourceId}`} item={item} />
              ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}

type TrajectoryItem = Awaited<ReturnType<typeof listTrajectory>>[number];

function TrajectoryEntry({ item }: { item: TrajectoryItem }) {
  const [publishLabel, , , , publishedLabel] = tList("T-4948");
  return (
    <li className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{item.title}</span>
        {item.credential ? (
          <span className="etiqueta-corta text-tinta-secundaria">{publishedLabel}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {item.credential ? (
          <PublishedActions title={item.title} credential={item.credential} />
        ) : (
          <ActionForm action={publishAction}>
            <input type="hidden" name="kind" value={item.kind} />
            <input type="hidden" name="sourceId" value={item.sourceId} />
            <AdminSubmitButton className="boton-primario min-h-11 px-4 py-2 text-sm">
              {publishLabel}
            </AdminSubmitButton>
          </ActionForm>
        )}
      </div>
    </li>
  );
}

function PublishedActions({
  title,
  credential,
}: {
  title: string;
  credential: NonNullable<TrajectoryItem["credential"]>;
}) {
  const [, unpublishLabel, viewPageLabel, linkedInLabel] = tList("T-4948");
  return (
    <>
      <Link
        href={`/verificar/${credential.publicId}`}
        className="boton-secundario min-h-11 px-4 py-2 text-sm"
      >
        {viewPageLabel}
      </Link>
      <a
        href={linkedInAddUrl({
          title,
          organization: t("T-001"),
          publishedAt: credential.publishedAt,
          url: siteUrl(`/verificar/${credential.publicId}`),
          certId: credential.publicId,
        })}
        target="_blank"
        rel="noopener noreferrer"
        className="boton-primario min-h-11 px-4 py-2 text-sm"
      >
        {linkedInLabel}
      </a>
      <ActionForm action={revokeAction}>
        <input type="hidden" name="publicId" value={credential.publicId} />
        <AdminSubmitButton className="boton-secundario min-h-11 px-4 py-2 text-sm">
          {unpublishLabel}
        </AdminSubmitButton>
      </ActionForm>
    </>
  );
}
