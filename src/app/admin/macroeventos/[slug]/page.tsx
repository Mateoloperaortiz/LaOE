import { notFound } from "next/navigation";
import { single } from "@/app/_lib/search";
import { selectableMembers } from "@/app/admin/_kit/members";
import { resolveTerm } from "@/app/admin/_kit/terms";
import { listEditions, listMacroevents } from "@/modules/events";
import { requireAdminActor } from "@/modules/identity";
import { listActiveMemberRefs, listMacroeventBoard, listMacroeventRoles } from "@/modules/people";
import { findMacroeventGroup, getGroupDetail } from "@/modules/permanence";
import type { TermRow } from "@/modules/terms";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { SectionNav } from "@/shared/admin-kit/SectionNav";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { Board } from "./_ui/Board";
import type { MacroContext } from "./_ui/Fields";
import { Team } from "./_ui/Team";

type Edition = Awaited<ReturnType<typeof listEditions>>["rows"][number];

// Las áreas de la vista, en el orden de T-2375.
const MACROEVENT_TABS = ["mesa", "equipo", "gap", "ediciones"] as const;

export async function generateMetadata({ params }: PageProps<"/admin/macroeventos/[slug]">) {
  const { slug } = await params;
  const event = (await listMacroevents()).find((row) => row.slug === slug);
  return { title: event ? `${event.name} · ${t("T-2344")}` : t("T-2344") };
}

function ViewFilter({
  context,
  terms,
  editions,
}: {
  context: MacroContext;
  terms: Pick<TermRow, "id" | "code">[];
  editions: Edition[];
}) {
  return (
    <ActionForm
      action={`/admin/macroeventos/${context.slug}`}
      className="flex flex-wrap items-end gap-3"
      method="get"
    >
      <input type="hidden" name="area" value={context.area} />
      <div className="flex flex-col gap-1">
        <label htmlFor="termId" className="text-sm font-semibold">
          {tList("T-570")[0]}
        </label>
        <select id="termId" name="termId" className={adminFieldClass} defaultValue={context.termId}>
          {terms.map((row) => (
            <option key={row.id} value={row.id}>
              {row.code}
            </option>
          ))}
        </select>
      </div>
      {editions.length ? (
        <div className="flex min-w-0 max-w-full flex-col gap-1">
          <label htmlFor="editionId" className="text-sm font-semibold">
            {t("T-2355")}
          </label>
          <select
            id="editionId"
            name="editionId"
            className={adminFieldClass}
            defaultValue={context.editionId}
          >
            {editions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <button className="boton-secundario" type="submit">
        {t("T-250")}
      </button>
    </ActionForm>
  );
}

function Editions({
  editions,
  editionsHref,
  boardHref,
}: {
  editions: Edition[];
  editionsHref: string;
  boardHref: (editionId: string) => string;
}) {
  const labels = tList("T-2375");
  return (
    <section className="flex flex-col items-start gap-4">
      <h2 className="text-display-md">{labels[3]}</h2>
      <p className="max-w-prose text-tinta-suave">{t("T-2372")}</p>
      <Link href={editionsHref} className="boton-secundario">
        {t("T-2356")}
      </Link>
      {editions.length ? (
        <ul className="m-0 w-full list-none divide-y divide-borde p-0">
          {editions.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <h3 className="font-semibold">{row.name}</h3>
                <p className="text-sm text-tinta-suave">{formatDateTime(row.startsAt)}</p>
              </div>
              <Link className="text-sm underline" href={boardHref(row.id)}>
                {labels[0]}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("T-2354")}</p>
      )}
    </section>
  );
}

export default async function MacroeventPage({
  params,
  searchParams,
}: PageProps<"/admin/macroeventos/[slug]">) {
  await requireAdminActor("/admin/macroeventos");
  const { slug } = await params;
  const search = await searchParams;
  const event = (await listMacroevents()).find((row) => row.slug === slug);
  if (!event) notFound();
  const [{ terms, term }, editionsResult, roles, activeMembers] = await Promise.all([
    resolveTerm(search.termId),
    listEditions({ q: "", eventId: event.id, page: 1, pageSize: 1000 }),
    listMacroeventRoles(event.slug),
    listActiveMemberRefs(),
  ]);
  if (!term) return <p>{t("T-650")}</p>;
  const editions = editionsResult.rows.sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  const edition = editions.find((row) => row.id === single(search.editionId)) ?? editions[0];
  const area = MACROEVENT_TABS.find((tab) => tab === single(search.area)) ?? "mesa";
  const context = { slug, termId: term.id, area, editionId: edition?.id ?? "" };
  const base = `/admin/macroeventos/${slug}`;
  const areaHref = (targetArea: string, editionId = context.editionId) =>
    `${base}?${new URLSearchParams({ termId: term.id, area: targetArea, ...(editionId ? { editionId } : {}) })}`;
  const tabLabels = tLabels("T-2375", MACROEVENT_TABS);
  const options = MACROEVENT_TABS.map((value) => ({
    value,
    label: tabLabels[value] ?? "",
    href: areaHref(value),
  }));
  const [board, group] = await Promise.all([
    edition ? listMacroeventBoard(edition.id) : [],
    findMacroeventGroup(event.id, term.id, area === "gap" ? "GAP" : "GT_MACROEVENT"),
  ]);
  const detail = group ? await getGroupDetail(group.id) : null;
  const members = selectableMembers(activeMembers);
  const editionsHref = `/admin/eventos/${event.id}/ediciones`;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link href="/admin/macroeventos" className="self-start text-sm underline">
          {t("T-2344")}
        </Link>
        <h1 className="text-display-lg">{event.name}</h1>
        <Link href={`${base}/normativa`} className="self-start underline">
          {t("T-4800")}
        </Link>
        <p className="max-w-prose text-tinta-suave">{t("T-2345")}</p>
      </header>
      <ViewFilter
        key={JSON.stringify([term.id, edition?.id])}
        context={context}
        terms={terms}
        editions={editions}
      />
      {single(search.guardado) === "1" ? (
        <output className="rounded-xl border border-borde px-4 py-3">{t("T-259")}</output>
      ) : null}
      <ErrorNotice look="small">{single(search.error)}</ErrorNotice>
      <SectionNav label={t("T-2344")} active={area} options={options} />
      {area === "mesa" ? (
        <Board
          context={context}
          roles={roles}
          board={board}
          members={members}
          hasEdition={!!edition}
          editionsHref={editionsHref}
        />
      ) : null}
      {area === "equipo" || area === "gap" ? (
        <>
          {term.permanenceClosedAt ? <p className="font-semibold">{t("T-2371")}</p> : null}
          <Team
            context={context}
            detail={detail}
            members={members}
            editions={editions}
            closed={!!term.permanenceClosedAt}
          />
        </>
      ) : null}
      {area === "ediciones" ? (
        <Editions
          editions={editions}
          editionsHref={editionsHref}
          boardHref={(editionId) => areaHref("mesa", editionId)}
        />
      ) : null}
    </div>
  );
}
