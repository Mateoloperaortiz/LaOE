import type { Metadata } from "next";
import { requireCommitteeAccess } from "@/app/_authz/committee";
import { type SearchParams, single } from "@/app/_lib/search";
import { areasFor, type CommitteeArea, listInternalRoster } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { Activities } from "./_ui/Activities";
import { Areas } from "./_ui/Areas";
import type { AreaProps } from "./_ui/area-props";
import { CommitteeHeader } from "./_ui/CommitteeHeader";
import { CommunicationArea } from "./_ui/CommunicationArea";
import { Finanzas } from "./_ui/Finanzas";
import { Handover } from "./_ui/Handover";
import { Personas } from "./_ui/Personas";

// Vista del comité por áreas (06-mapa-del-sitio.md, ADR-058): la ven ADMIN, el líder técnico y la
// dirección por sus cargos, cada uno con las pestañas de sus capacidades. Nunca correos ni celulares.

export async function generateMetadata({
  params,
}: PageProps<"/admin/comites/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const roster = await listInternalRoster(slug);
  return { title: roster?.committee.name ?? "" };
}

export default async function ComitePage({
  params,
  searchParams,
}: PageProps<"/admin/comites/[slug]">) {
  const { slug } = await params;
  const search = await searchParams;
  const access = await requireCommitteeAccess(slug, `/admin/comites/${slug}`);
  const term = access.roster.term ?? (await getCurrentTerm());
  const areas = areasFor(access.capabilities);
  const requested = single(search.area) as CommitteeArea;
  const area = areas.includes(requested) ? requested : (areas[0] ?? "personas");

  return (
    <div className="flex flex-col gap-8">
      <CommitteeHeader committee={access.roster.committee} term={term}>
        <Notices area={area} search={search} />
      </CommitteeHeader>
      <Areas slug={slug} active={area} areas={areas} />
      <AreaContent area={area} access={access} term={term} search={search} />
    </div>
  );
}

function Notices({ area, search }: { area: CommitteeArea; search: SearchParams }) {
  const guardado = single(search.guardado);
  const agregado = single(search.agregado);
  const serie = single(search.serie);
  const hasta = single(search.hasta);
  return (
    <>
      <DoneNotice look="blue">{guardado === "1" ? t("T-259") : null}</DoneNotice>
      {area === "comunicacion" && guardado === "pieza" && <output>{tList("T-5179")[2]}</output>}
      {area === "comunicacion" && guardado === "difusion" && <output>{tList("T-5182")[2]}</output>}
      <DoneNotice look="blue">{agregado ? t("T-2161", { nombre: agregado }) : null}</DoneNotice>
      <DoneNotice look="blue">{single(search.pedido) === "1" ? t("T-2160") : null}</DoneNotice>
      <DoneNotice look="blue">
        {serie ? t("T-655", { n: serie, fecha: hasta ? formatDate(new Date(hasta)) : "" }) : null}
      </DoneNotice>
      <ErrorNotice>{single(search.accion) ? null : single(search.error)}</ErrorNotice>
    </>
  );
}

function AreaContent({ area, ...props }: AreaProps & { area: CommitteeArea }) {
  const { committee } = props.access.roster;
  switch (area) {
    case "personas":
      return (
        <>
          <Personas {...props} />
          <Handover committeeId={committee.id} />
        </>
      );
    case "actividades":
      return <Activities {...props} />;
    case "comunicacion":
      return <CommunicationArea {...props} />;
    case "aliados":
      return (
        <section aria-label={tList("T-2174")[3]} className="flex flex-col gap-2">
          <p className="max-w-prose text-lg">{t("T-2186")}</p>
          <p className="text-tinta-suave">{t("T-240")}</p>
        </section>
      );
    case "finanzas":
      return <Finanzas committee={committee} guardado={single(props.search.guardado)} />;
  }
}
