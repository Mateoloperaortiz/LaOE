import type { ReactNode } from "react";
import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { formatPercent } from "@/app/_lib/figures";
import {
  type CampaignQuotaStatus,
  getCampaignQuotaStatus,
  listActiveCampaigns,
} from "@/modules/comms";
import { listOccasionsBetween, listPendingReviews } from "@/modules/participation";
import { listCommitteesMissingRequiredRoles } from "@/modules/people";
import { boardIndicators, countPendingFor } from "@/modules/permanence";
import { Numeral } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

// Los panoramas por rol (ADR-169): un bloque por cada rol del actor, con numerales grandes en la
// letra condensada. Son agregados sin nombres, salvo la dirección de un comité, que ya ve a su
// gente.

const DAY_MS = 86_400_000;

type Term = { id: string; code: string };
type Board = NonNullable<Awaited<ReturnType<typeof boardIndicators>>>;
type Occasion = Awaited<ReturnType<typeof listOccasionsBetween>>[number];
type Committee = AdminAreaRoles["committees"][number]["committee"];

const seesBoard = (roles: AdminAreaRoles) => roles.isAdmin || roles.isBoard;

/** Los comités con bloque propio; ADMIN ya los ve todos en el de la junta. */
function directedCommittees(roles: AdminAreaRoles): Committee[] {
  if (roles.isAdmin) return [];
  return roles.committees
    .filter((item) => item.capabilities.length > 0)
    .map((item) => item.committee);
}

/** Si el actor tiene algún bloque en el Panorama. */
export function hasPanorama(roles: AdminAreaRoles): boolean {
  return seesBoard(roles) || directedCommittees(roles).length > 0;
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="panorama-bloque">
      <h2 id={id} className="panorama-titulo">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Figure({ label, value, href }: { label: string; value: number | string; href?: string }) {
  const body = (
    <>
      <Numeral value={value} className="panorama-cifra-valor" />
      <span className="panorama-cifra-label">
        <span className="sr-only">{value} </span>
        {label}
      </span>
    </>
  );
  return (
    <li className="panorama-cifra">
      {href ? (
        <Link href={href} className="panorama-cifra-enlace">
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}

/** Las personas en riesgo de un comité o de toda la OE, contando a las que ya no alcanzan. */
const belowPace = (row: { atRisk: number; outOfReach: number }) => row.atRisk + row.outOfReach;

function OccasionList({ occasions }: { occasions: Occasion[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {occasions.map((row) => (
        <li key={row.id}>
          <Link href={`/admin/ocasiones/${row.id}`} className="font-semibold">
            {row.title}
          </Link>{" "}
          <span className="text-sm text-tinta-secundaria">{formatDateTime(row.startsAt)}</span>
        </li>
      ))}
    </ul>
  );
}

function CommitteeHealth({
  committees,
  missingBy,
}: {
  committees: Board["committees"];
  missingBy: Map<string, number>;
}) {
  const [caption, committee, members, attendance, risk, seats] = tList("T-4927");
  return (
    <div className="admin-table-region overflow-x-auto">
      <table className="admin-data-table w-full text-sm">
        <caption className="etiqueta-corta text-left text-tinta-secundaria">{caption}</caption>
        <thead>
          <tr className="text-left">
            {[committee, members, attendance, risk, seats].map((label) => (
              <th key={label} scope="col" className="py-2 pr-3 text-xs">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {committees.map((row) => (
            <tr key={row.committeeId} className="border-t border-borde">
              <td className="py-2 pr-3 font-semibold">{row.committeeName}</td>
              <td className="py-2 pr-3 tabular-nums">{row.members}</td>
              <td className="py-2 pr-3 tabular-nums">{formatPercent(row.attendance)}</td>
              <td className="py-2 pr-3 tabular-nums">{belowPace(row)}</td>
              <td className="py-2 pr-3 tabular-nums">{missingBy.get(row.committeeId) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BoardBlock({
  board,
  missingBy,
  assemblies,
}: {
  board: Board;
  /** Cuántos cargos obligatorios le faltan a cada comité. */
  missingBy: Map<string, number>;
  assemblies: Occasion[];
}) {
  const [active, newcomers, risk, attendance] = tList("T-4923");
  return (
    <Block id="panorama-junta" title={tList("T-4922")[0]}>
      <ul className="panorama-cifras">
        <Figure label={active} value={board.cards.active} href="/admin/junta" />
        <Figure label={newcomers} value={board.cards.newcomers} />
        <Figure label={risk} value={belowPace(board.cards)} />
        <Figure label={attendance} value={formatPercent(board.cards.meetingAttendance)} />
      </ul>
      {board.committees.length > 0 ? (
        <CommitteeHealth committees={board.committees} missingBy={missingBy} />
      ) : null}
      {assemblies.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="etiqueta-corta text-tinta-secundaria">{tList("T-4927")[6]}</h3>
          <OccasionList occasions={assemblies} />
        </div>
      ) : null}
    </Block>
  );
}

function PeopleBlock({
  board,
  evaluations,
  reviews,
}: {
  board: Board | null;
  evaluations: number;
  reviews: number;
}) {
  const [risk, evaluationsLabel, evidence] = tList("T-4924");
  const mostAtRisk = (board?.committees ?? [])
    .filter((row) => belowPace(row) > 0)
    .sort((a, b) => belowPace(b) - belowPace(a))
    .slice(0, 5);
  return (
    <Block id="panorama-gh" title={tList("T-4922")[1]}>
      <ul className="panorama-cifras">
        <Figure
          label={risk}
          value={board ? belowPace(board.cards) : 0}
          href="/admin/permanencia/cumplimiento"
        />
        <Figure
          label={evaluationsLabel}
          value={evaluations}
          href="/admin/permanencia/evaluaciones"
        />
        <Figure label={evidence} value={reviews} href="/admin/gamificacion/revision" />
      </ul>
      {mostAtRisk.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {mostAtRisk.map((row) => (
            <li key={row.committeeId} className="flex justify-between gap-3">
              <span className="font-semibold">{row.committeeName}</span>
              <span className="tabular-nums">{belowPace(row)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Block>
  );
}

function CommitteeBlock({
  committee,
  board,
  upcoming,
}: {
  committee: Committee;
  board: Board | null;
  upcoming: Occasion[];
}) {
  const [members, attendance, risk, next, noNext] = tList("T-4925");
  const row = board?.committees.find((entry) => entry.committeeId === committee.id);
  const href = `/admin/comites/${committee.slug}`;
  return (
    <Block
      id={`panorama-comite-${committee.slug}`}
      title={t("T-4928", { comité: committee.name, rol: tList("T-4922")[2] })}
    >
      <ul className="panorama-cifras">
        <Figure label={members} value={row?.members ?? 0} href={href} />
        <Figure label={attendance} value={formatPercent(row?.attendance ?? null)} />
        <Figure label={risk} value={row ? belowPace(row) : 0} href={`${href}/permanencia`} />
      </ul>
      <div className="flex flex-col gap-2">
        <h3 className="etiqueta-corta text-tinta-secundaria">{next}</h3>
        {upcoming.length === 0 ? (
          <p className="text-sm text-tinta-secundaria">{noNext}</p>
        ) : (
          <OccasionList occasions={upcoming} />
        )}
      </div>
    </Block>
  );
}

function CampaignsBlock({
  campaigns,
  quota,
}: {
  campaigns: Awaited<ReturnType<typeof listActiveCampaigns>>;
  quota: CampaignQuotaStatus;
}) {
  const [active, left, noQuota, none] = tList("T-4926");
  const { daily } = quota;
  return (
    <Block id="panorama-comms" title={tList("T-4922")[3]}>
      <ul className="panorama-cifras">
        <Figure label={active} value={campaigns.length} href="/admin/campanas" />
        <Figure
          label={daily ? left : noQuota}
          value={daily ? Math.max(0, daily.ceiling - daily.sentToday - daily.claimed) : "—"}
        />
      </ul>
      {campaigns.length === 0 ? (
        <p className="text-sm text-tinta-secundaria">{none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {campaigns.map((row) => (
            <li key={row.id}>
              <Link href={`/admin/campanas/${row.id}`} className="font-semibold">
                {row.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

/** Solo para quien tiene algún bloque (`hasPanorama`). */
export async function Panorama({ roles, term }: { roles: AdminAreaRoles; term: Term | null }) {
  const showBoard = seesBoard(roles);
  const now = new Date();
  const within = (days: number) => new Date(now.getTime() + days * DAY_MS);
  const [board, missing, upcoming, reviews, evaluations, campaigns, quota] = await Promise.all([
    term ? boardIndicators(term.id, now) : null,
    term && showBoard ? listCommitteesMissingRequiredRoles(term.id) : [],
    listOccasionsBetween(now, within(30)),
    term && roles.isAdmin ? listPendingReviews(term.id) : [],
    term && roles.isAdmin ? countPendingFor(roles.actor.personId, term.id) : 0,
    // Las campañas son de ADMIN: la VP de Comunicaciones todavía no tiene acceso propio a ellas.
    roles.isAdmin ? listActiveCampaigns() : [],
    roles.isAdmin ? getCampaignQuotaStatus(now) : null,
  ]);

  return (
    <div className="panorama flex flex-col gap-6">
      {showBoard && board ? (
        <BoardBlock
          board={board}
          missingBy={new Map(missing.map((row) => [row.committee.id, row.missing.length]))}
          assemblies={upcoming.filter((row) => row.kind === "ASSEMBLY")}
        />
      ) : null}
      {roles.isAdmin ? (
        <PeopleBlock board={board} evaluations={evaluations} reviews={reviews.length} />
      ) : null}
      {directedCommittees(roles).map((committee) => (
        <CommitteeBlock
          key={committee.id}
          committee={committee}
          board={board}
          upcoming={upcoming
            .filter((row) => row.committeeId === committee.id && row.startsAt < within(14))
            .slice(0, 5)}
        />
      ))}
      {quota ? <CampaignsBlock campaigns={campaigns} quota={quota} /> : null}
    </div>
  );
}
