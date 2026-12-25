import { single } from "@/app/_lib/search";
import { committeeRolesLabel, type RosterMember } from "@/modules/people";
import { ElectionGuidance } from "@/modules/people/components/ElectionGuidance";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { TableHead } from "../../../personas/_ui/fields";
import type { AreaProps } from "./area-props";
import type { PanelFrame } from "./CommitteePanel";
import { areaHref } from "./href";
import { Representation } from "./Representation";
import { AddPanel, RemovalPanel, RolesPanel } from "./RosterPanels";

/**
 * Área Personas (ADR-058): el roster con sus cargos, agregar miembros activos con cupo y pedir a GH un
 * retiro. Los cargos de dirección solo se tocan con DIRECTION.
 */
export function Personas({ access, term, search }: AreaProps) {
  const { committee, members } = access.roster;
  const { slug } = committee;
  const canDirect = access.capabilities.has("DIRECTION");
  const accion = single(search.accion);
  const chosen = members.find((member) => member.personId === single(search.persona));
  const frame: PanelFrame = { slug, area: "personas", error: single(search.error) };

  return (
    <section aria-label={t("T-2145")} className="flex flex-col gap-4">
      <ElectionGuidance />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-display-md">{t("T-2145")}</h2>
          <p className="max-w-prose text-sm text-tinta-suave">{t("T-2146")}</p>
        </div>
        {term ? (
          <Link href={areaHref(slug, "personas", { accion: "agregar" })} className="boton-primario">
            {t("T-2147")}
          </Link>
        ) : null}
      </div>
      {term ? (
        <Representation
          committee={committee}
          termId={term.id}
          members={members}
          canRoster={access.isAdmin || access.capabilities.has("ROSTER")}
        />
      ) : null}
      {term && members.length > 0 ? (
        <RosterTable
          slug={slug}
          members={members}
          isAdmin={access.isAdmin}
          actorId={access.actor.personId}
        />
      ) : (
        <p className="text-tinta-suave">{t(term ? "T-384" : "T-2140")}</p>
      )}
      {accion === "cargos" && chosen ? (
        <RolesPanel
          frame={frame}
          member={chosen}
          committeeName={committee.name}
          canDirect={canDirect}
        />
      ) : null}
      {accion === "retiro" && chosen ? <RemovalPanel frame={frame} member={chosen} /> : null}
      {accion === "agregar" ? (
        <AddPanel
          frame={frame}
          committeeId={committee.id}
          termId={term?.id}
          q={single(search.q).trim()}
          canDirect={canDirect}
        />
      ) : null}
    </section>
  );
}

function RosterTable({
  slug,
  members,
  isAdmin,
  actorId,
}: {
  slug: string;
  members: RosterMember[];
  isAdmin: boolean;
  actorId: string;
}) {
  const columnas = tList("T-2152");
  return (
    <AdminTableRegion
      label={tList("T-651")[1]}
      className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde"
    >
      <table className="admin-data-table w-full text-left text-sm">
        <TableHead labels={columnas} />
        <tbody>
          {members.map((member) => (
            <tr
              key={member.personId}
              id={`persona-${member.personId}`}
              className="border-t border-borde align-top"
            >
              <td data-label={columnas[0]} className="px-3 py-2 font-semibold">
                {member.fullName}
              </td>
              <td data-label={columnas[1]} className="px-3 py-2">
                {committeeRolesLabel(member.roles, member.roleLabel)}
              </td>
              <td data-label={columnas[2]} className="px-3 py-2">
                {member.personId === actorId && !isAdmin ? (
                  <span className="text-tinta-suave">{t("T-2154")}</span>
                ) : (
                  <MemberActions slug={slug} personId={member.personId} isAdmin={isAdmin} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminTableRegion>
  );
}

function MemberActions({
  slug,
  personId,
  isAdmin,
}: {
  slug: string;
  personId: string;
  isAdmin: boolean;
}) {
  return (
    <span className="flex flex-wrap gap-2">
      <Link
        href={areaHref(slug, "personas", { accion: "cargos", persona: personId })}
        className="boton-secundario"
      >
        {tList("T-2152")[1]}
      </Link>
      <Link
        href={
          isAdmin
            ? `/admin/personas/${personId}?pestana=membresia`
            : areaHref(slug, "personas", { accion: "retiro", persona: personId })
        }
        className="boton-secundario"
      >
        {t(isAdmin ? "T-2172" : "T-2155")}
      </Link>
    </span>
  );
}
