import type { Metadata } from "next";
import { type SearchParams, single } from "@/app/_lib/search";
import { CALL_ENTRY_STATUSES, getCall, listMyEntries, listOpenCalls } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { listGroupIdsOf, listGroupRefs } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { BarraTitulo, Insignia, SelloOE } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { Vacio } from "../_ui/Vacio";
import { OpenCall } from "./_ui/OpenCall";

export const metadata: Metadata = { title: t("T-144") };

const STATUS_BACKGROUND = {
  APPLIED: "sky",
  ACCEPTED: "amarillo",
  WAITLISTED: "paper",
  REJECTED: "naranja",
} as const satisfies Record<(typeof CALL_ENTRY_STATUSES)[number], string>;

function appliedMessage(status: string, group: string): string | null {
  switch (status) {
    case "ACCEPTED":
      return t("T-148", { grupo: group });
    case "WAITLISTED":
      return t("T-147");
    case "APPLIED":
      return t("T-901", { grupo: group });
    default:
      return null;
  }
}

export default async function ConvocatoriasPage({ searchParams }: PageProps<"/app/convocatorias">) {
  const actor = await requireActor("/app/convocatorias");
  const search: SearchParams = await searchParams;
  const inscrita = single(search.inscrita);
  const convocatoriaId = single(search.convocatoria);
  const [term, mine, myGroups] = await Promise.all([
    getCurrentTerm(),
    listMyEntries(actor.personId),
    listGroupIdsOf(actor.personId),
  ]);
  const open = term ? await listOpenCalls(term.id) : [];
  const groups = await listGroupRefs([
    ...open.map((call) => call.groupId),
    ...mine.map((entry) => entry.groupId),
  ]);
  const justApplied = inscrita && convocatoriaId ? await getCall(convocatoriaId) : null;
  const entryLabels = tLabels("T-899", CALL_ENTRY_STATUSES);
  const appliedIds = new Set(mine.map((entry) => entry.callId));
  const groupName = (id: string) => groups.get(id)?.name ?? "";
  const message = justApplied ? appliedMessage(inscrita, groupName(justApplied.groupId)) : null;

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-display-lg">{t("T-144")}</h1>
        <p className="max-w-prose text-lg">{t("T-145")}</p>
        {message ? (
          <output className="flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
            {message}
            {inscrita === "ACCEPTED" ? <SelloOE tamano="sm" /> : null}
          </output>
        ) : null}
      </header>

      <section aria-labelledby="abiertas" className="flex flex-col gap-4">
        <BarraTitulo color="amarillo" className="self-start">
          <span id="abiertas">{t("T-144")}</span>
        </BarraTitulo>
        {open.length === 0 ? (
          <Vacio texto={t("T-896")} />
        ) : (
          <ul className="grid list-none gap-4 p-0 md:grid-cols-2">
            {open.map((call) => (
              <li key={call.id}>
                <OpenCall
                  call={call}
                  group={groupName(call.groupId)}
                  standing={{
                    onLeave: actor.membershipStatus === "ON_LEAVE",
                    inGroup: myGroups.includes(call.groupId),
                    applied: appliedIds.has(call.id),
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="mis-inscripciones" className="flex flex-col gap-4">
        <BarraTitulo color="azul" className="self-start">
          <span id="mis-inscripciones">{t("T-902")}</span>
        </BarraTitulo>
        {mine.length === 0 ? (
          <p className="text-tinta-suave">—</p>
        ) : (
          <ul className="flex list-none flex-col gap-2 p-0">
            {mine.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-semibold">{entry.callTitle}</span>
                <span className="text-tinta-suave">{groupName(entry.groupId)}</span>
                <Insignia fondo={STATUS_BACKGROUND[entry.status]}>
                  {entryLabels[entry.status] ?? entry.status}
                </Insignia>
                {entry.status === "REJECTED" ? (
                  <span className="text-tinta-suave">
                    {t("T-906", { grupo: groupName(entry.groupId) })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
