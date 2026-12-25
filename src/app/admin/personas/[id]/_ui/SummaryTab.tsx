import { countOpenTasksFor, latestContact, listInteractions } from "@/modules/crm";
import type { ActorPermission } from "@/modules/identity";
import {
  assemblyStatusFor,
  attendedRequired,
  balanceFor,
  requiredTotal,
} from "@/modules/participation";
import type { Person360 } from "@/modules/people";
import { listTeamParticipations } from "@/modules/permanence";
import { TeamParticipations } from "@/modules/permanence/components/TeamParticipations";
import type { TermRow } from "@/modules/terms";
import { AdminFact } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { permissionLabel } from "./person";
import { RecentActivity } from "./TimelineTab";

/** Cuántas entradas de la línea muestra la ficha como actividad reciente. */
const RECENT_ACTIVITY = 8;

/** La ficha abre con la actividad reciente y, al lado, las propiedades (ADR-169). */
export async function SummaryTab({
  data,
  term,
  permissions,
  committeeNames,
  actorId,
}: {
  data: Person360;
  term: TermRow | null;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  actorId: string;
}) {
  const personId = data.person.id;
  const [interactions, openTasks, lastContact, balance, assemblies, teams] = await Promise.all([
    listInteractions(personId, "ALL"),
    countOpenTasksFor(personId),
    latestContact(personId),
    term && balanceFor(personId, term.id),
    term && assemblyStatusFor(personId, term),
    term && listTeamParticipations([personId], term.id),
  ]);
  const [
    lastContactLabel,
    tasksLabel,
    consentsLabel,
    permissionsLabel,
    pointsLabel,
    assembliesLabel,
  ] = tList("T-453");
  const liveConsents = data.consents.filter((item) => item.live !== null).length;
  const [activityTitle, propertiesTitle] = tList("T-4917");
  return (
    <div className="persona-ficha">
      <div className="flex min-w-0 flex-col gap-6">
        {term ? <TeamParticipations items={teams?.get(personId) ?? []} term={term.code} /> : null}
        <section aria-labelledby="ficha-actividad" className="flex flex-col gap-3">
          <h2 id="ficha-actividad" className="text-titulo-md">
            {activityTitle}
          </h2>
          <RecentActivity
            personId={personId}
            interactions={interactions.slice(0, RECENT_ACTIVITY)}
            actorId={actorId}
          />
        </section>
      </div>
      <aside aria-label={propertiesTitle} className="persona-ficha-propiedades">
        <dl className="flex flex-col gap-4">
          <AdminFact
            label={lastContactLabel}
            value={lastContact ? formatDateTime(lastContact) : null}
          />
          <AdminFact label={tasksLabel} value={openTasks} />
          <AdminFact label={consentsLabel} value={`${liveConsents} / ${data.consents.length}`} />
          <AdminFact
            label={permissionsLabel}
            value={
              permissions.map((item) => permissionLabel(item, committeeNames)).join(", ") || null
            }
          />
          <AdminFact label={pointsLabel} value={balance} />
          <AdminFact
            label={assembliesLabel}
            value={
              assemblies &&
              t("T-670", {
                n: attendedRequired(assemblies.requirement, assemblies.compliance),
                total: requiredTotal(assemblies.requirement),
              })
            }
          />
        </dl>
      </aside>
    </div>
  );
}
