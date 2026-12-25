import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { loadCalls } from "@/app/_reads/calls";
import { BarSection } from "@/app/_ui/BarSection";
import { CALL_ENTRY_STATUSES, getCall, type listMyEntries } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { Insignia, SelloOE } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { Vacio } from "../_ui/Vacio";
import { entryMessage } from "./_ui/call-terms";
import { OpenCall } from "./_ui/OpenCall";

export const metadata: Metadata = { title: t("T-144") };

const STATUS_BACKGROUND = {
  APPLIED: "sky",
  ACCEPTED: "amarillo",
  WAITLISTED: "paper",
  REJECTED: "naranja",
} as const satisfies Record<(typeof CALL_ENTRY_STATUSES)[number], string>;

type Entry = Awaited<ReturnType<typeof listMyEntries>>[number];

function EntryRow({ entry, group }: { entry: Entry; group: string }) {
  const entryLabels = tLabels("T-899", CALL_ENTRY_STATUSES);
  return (
    <li className="flex flex-wrap items-center gap-3 text-sm">
      <span className="font-semibold">{entry.callTitle}</span>
      <span className="text-tinta-suave">{group}</span>
      <Insignia fondo={STATUS_BACKGROUND[entry.status]}>
        {entryLabels[entry.status] ?? entry.status}
      </Insignia>
      {entry.status === "REJECTED" ? (
        <span className="text-tinta-suave">{t("T-906", { grupo: group })}</span>
      ) : null}
    </li>
  );
}

export default async function ConvocatoriasPage({ searchParams }: PageProps<"/app/convocatorias">) {
  const actor = await requireActor("/app/convocatorias");
  const search = await searchParams;
  const inscrita = single(search.inscrita);
  const convocatoriaId = single(search.convocatoria);
  const { open, mine, groupName } = await loadCalls(actor);
  const justApplied = inscrita && convocatoriaId ? await getCall(convocatoriaId) : null;
  const message = justApplied ? entryMessage(inscrita, groupName(justApplied.groupId)) : null;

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

      <BarSection id="abiertas" color="amarillo" title={t("T-144")} gap={4}>
        {open.length === 0 ? (
          <Vacio texto={t("T-896")} />
        ) : (
          <ul className="grid list-none gap-4 p-0 md:grid-cols-2">
            {open.map((call) => (
              <li key={call.id}>
                <OpenCall
                  call={call}
                  group={groupName(call.groupId)}
                  onLeave={actor.membershipStatus === "ON_LEAVE"}
                />
              </li>
            ))}
          </ul>
        )}
      </BarSection>

      <BarSection id="mis-inscripciones" color="azul" title={t("T-902")} gap={4}>
        {mine.length === 0 ? (
          <p className="text-tinta-suave">—</p>
        ) : (
          <ul className="flex list-none flex-col gap-2 p-0">
            {mine.map((entry) => (
              <EntryRow key={entry.id} entry={entry} group={groupName(entry.groupId)} />
            ))}
          </ul>
        )}
      </BarSection>
    </div>
  );
}
