import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single, withQuery } from "@/app/_lib/search";
import { listSanctionsOfTerm } from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { SplitView } from "@/shared/ui/SplitView";
import { EmptyState } from "@/shared/ui/States";
import { WorkTable } from "@/shared/ui/WorkTable";
import { SavedBanner } from "../_kit/SavedBanner";
import { decidesAs } from "../_kit/seats";
import { listCandidates, RecordSanction } from "./_ui/RecordSanction";
import { SanctionDetail, StateBadge } from "./_ui/SanctionDetail";

// Faltas y sanciones de Gestión Humana (ADR-196): quien decide por la VP de GH registra cualquier
// sanción, que vale de una vez, y anula una avalada con su motivo. Las faltas que anotan los
// comités le llegan a «Avales». ADMIN ve la lista sin botones: no sanciona.

const [titulo, intro] = tList("T-5097");
export const metadata: Metadata = { title: titulo };

const PATH = "/admin/faltas";

export default async function Page({ searchParams }: PageProps<"/admin/faltas">) {
  const roles = await requireAdminAreaRoles(PATH);
  const canAct = decidesAs(roles, "VP_GH");
  if (!roles.isAdmin && !canAct) redirect("/admin");
  const query = await searchParams;
  const term = await getCurrentTerm();
  if (!term) return <ScreenHeader title={titulo} description={t("T-827")} />;

  const sanctions = await listSanctionsOfTerm(term.id);
  const selected = sanctions.find((row) => row.id === single(query.sancion));
  const candidates = canAct && single(query.nueva) === "1" ? await listCandidates(term.id) : null;
  const [person, , empty] = tList("T-5098");
  const [, kind, committee, date, state] = tList("T-5101");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={titulo}
        description={intro}
        actions={
          canAct ? (
            <Link
              href={withQuery(PATH, { nueva: "1" })}
              className={buttonClass({ area: "operacion" })}
            >
              {tList("T-2232")[0]}
            </Link>
          ) : null
        }
      />
      <SavedBanner error={single(query.error)} saved={query.guardado === "1"} />
      <SplitView
        list={
          <WorkTable
            caption={titulo}
            columns={[
              { key: "persona", label: person },
              { key: "tipo", label: kind },
              { key: "comite", label: committee },
              { key: "fecha", label: date },
              { key: "estado", label: state },
            ]}
            rows={sanctions.map((row) => ({
              id: row.id,
              current: row.id === selected?.id,
              cells: {
                persona: (
                  <Link
                    href={withQuery(PATH, { sancion: row.id })}
                    scroll={false}
                    className="font-semibold text-tinta no-underline hover:underline"
                  >
                    {row.personName}
                  </Link>
                ),
                tipo: row.kindLabel,
                comite: row.committeeName ?? "—",
                fecha: formatDay(row.occurredOn),
                estado: <StateBadge sanction={row} />,
              },
            }))}
            empty={<EmptyState title={empty} />}
          />
        }
        detail={
          candidates ? (
            <RecordSanction candidates={candidates} />
          ) : selected ? (
            <SanctionDetail sanction={selected} canRevoke={canAct} />
          ) : null
        }
      />
    </div>
  );
}
