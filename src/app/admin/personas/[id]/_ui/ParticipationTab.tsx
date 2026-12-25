import { type ExcuseState, listExcuseStates } from "@/modules/crm";
import {
  type AchievementRow,
  type BadgeRow,
  BOOSTER_STATES,
  type BoosterView,
  boosterName,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  type CheckInRow,
  getOccasionsByIds,
  type LedgerListRow,
  listAchievementsForPerson,
  listBoostersFor,
  listCheckInsForPerson,
  listEntriesForPerson,
  type OccasionRow,
  POINT_ENTRY_KINDS,
} from "@/modules/participation";
import { attendanceCell, excuseCell } from "@/modules/participation/admin";
import { AdminBlock } from "@/shared/admin-kit/AdminFields";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PlainTableHead } from "../../../_kit/table";

type TermCodes = ReadonlyMap<string, string>;

export async function ParticipationTab({
  personId,
  termCodes,
}: {
  personId: string;
  termCodes: TermCodes;
}) {
  const [checkIns, entries, achievements, boosters, excuses] = await Promise.all([
    listCheckInsForPerson(personId),
    listEntriesForPerson(personId),
    listAchievementsForPerson(personId),
    listBoostersFor(personId),
    listExcuseStates({ personId }),
  ]);
  const occasions = await getOccasionsByIds(checkIns.map((item) => item.occasionId));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/admin/ledger?personId=${personId}&accion=ajustar`}
          className="boton-primario min-h-9 px-4 py-1 text-sm"
        >
          {t("T-625")}
        </Link>
        <Link href={`/admin/ledger?personId=${personId}`} className="text-sm underline">
          {t("T-622")}
        </Link>
      </div>
      <CheckIns checkIns={checkIns} occasions={occasions} excuses={excuses} termCodes={termCodes} />
      <Ledger entries={entries} termCodes={termCodes} />
      {achievements.length > 0 || boosters.length > 0 ? (
        <Achievements achievements={achievements} boosters={boosters} />
      ) : null}
    </div>
  );
}

function CheckIns({
  checkIns,
  occasions,
  excuses,
  termCodes,
}: {
  checkIns: CheckInRow[];
  occasions: Map<string, OccasionRow>;
  excuses: ExcuseState[];
  termCodes: TermCodes;
}) {
  const excuseStates = new Map(excuses.map((item) => [item.occasionId, item.status]));
  const statusLabels = tLabels("T-597", CHECK_IN_STATUSES);
  const sourceLabels = tLabels("T-596", CHECK_IN_SOURCES);
  const occasionHeader = tList("T-562")[1];
  const [, , timeHeader, sourceHeader, statusHeader] = tList("T-595");
  const attendanceHeader = t("T-3577");
  const excuseHeader = t("T-3581");
  return (
    <AdminBlock title={tList("T-668")[0]}>
      {checkIns.length === 0 ? (
        <p className="text-tinta-suave">{t("T-669")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="admin-data-table w-full text-sm">
            <PlainTableHead
              columns={[
                occasionHeader,
                timeHeader,
                sourceHeader,
                statusHeader,
                attendanceHeader,
                excuseHeader,
              ]}
            />
            <tbody>
              {checkIns.map((item) => {
                const occasion = occasions.get(item.occasionId);
                return (
                  <tr key={item.id} className="border-borde border-t">
                    <td data-label={occasionHeader} className="py-2 pr-4 font-semibold">
                      {occasion ? (
                        <>
                          <Link href={`/admin/ocasiones/${occasion.id}`}>{occasion.title}</Link>
                          <span className="text-tinta-suave">
                            {" "}
                            · {termCodes.get(occasion.termId) ?? ""}
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label={timeHeader} className="py-2 pr-4 whitespace-nowrap">
                      {formatDateTime(item.at)}
                    </td>
                    <td data-label={sourceHeader} className="py-2 pr-4">
                      {sourceLabels[item.source] ?? item.source}
                    </td>
                    <td data-label={statusHeader} className="py-2 pr-4">
                      {statusLabels[item.status] ?? item.status}
                    </td>
                    <td data-label={attendanceHeader} className="py-2 pr-4">
                      {attendanceCell(item)}
                    </td>
                    <td data-label={excuseHeader} className="py-2 pr-4">
                      {excuseCell(item, excuseStates.get(item.occasionId))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AdminBlock>
  );
}

function Ledger({ entries, termCodes }: { entries: LedgerListRow[]; termCodes: TermCodes }) {
  const kindLabels = tLabels("T-085", POINT_ENTRY_KINDS);
  const [date, , term, movement, points, reason] = tList("T-623");
  return (
    <AdminBlock title={tList("T-668")[1]}>
      {entries.length === 0 ? (
        <p className="text-tinta-suave">{t("T-086")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="admin-data-table w-full text-sm">
            <PlainTableHead columns={[date, term, movement, points, reason]} />
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-borde border-t">
                  <td data-label={date} className="py-2 pr-4 whitespace-nowrap">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td data-label={term} className="py-2 pr-4">
                    {termCodes.get(entry.termId) ?? ""}
                  </td>
                  <td data-label={movement} className="py-2 pr-4">
                    {kindLabels[entry.kind] ?? entry.kind}
                  </td>
                  <td
                    data-label={points}
                    className={`py-2 pr-4 tabular-nums ${entry.points < 0 ? "text-oe-orange" : ""}`}
                  >
                    {entry.points > 0 ? `+${entry.points}` : entry.points}
                  </td>
                  <td data-label={reason} className="py-2 pr-4">
                    {entry.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminBlock>
  );
}

function Achievements({
  achievements,
  boosters,
}: {
  achievements: Array<AchievementRow & { badge: BadgeRow }>;
  boosters: BoosterView[];
}) {
  const boosterStates = tLabels("T-2455", BOOSTER_STATES);
  return (
    <AdminBlock title={tList("T-2404")[4]}>
      <ul className="flex list-none flex-col gap-2 p-0 text-sm">
        {achievements.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{item.badge.name}</span>
            <span className="tabular-nums">{item.badge.level}</span>
            <span className="text-tinta-suave">{formatDateTime(item.unlockedAt)}</span>
            {item.historical ? <span className="eyebrow text-xs">{tList("T-2571")[5]}</span> : null}
          </li>
        ))}
        {boosters.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{boosterName(item.kind)}</span>
            <span>{boosterStates[item.state] ?? item.state}</span>
            <span className="text-tinta-suave">
              {t("T-2456", { fecha: formatDateTime(item.expiresAt) })}
            </span>
          </li>
        ))}
      </ul>
    </AdminBlock>
  );
}
