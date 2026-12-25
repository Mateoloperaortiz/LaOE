import type { ReactNode } from "react";
import { listCommitteeViability, VIABILITY_ALERTS } from "@/modules/participation";
import { type InternalCommittee, listCommitteesMissingRequiredRoles } from "@/modules/people";
import type { TermRow } from "@/modules/terms";
import { CommitteeLogo, Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";

/** El comité y el término, con sus avisos de viabilidad (Regl. art. 25 y 26) y de cargos por llenar. */
export async function CommitteeHeader({
  committee,
  term,
  children,
}: {
  committee: InternalCommittee;
  term: TermRow | null;
  children: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <CommitteeLogo slug={committee.slug} name={committee.name} size={64} />
        <div className="flex flex-col">
          <span className="eyebrow">{tList("T-651")[0]}</span>
          <h1 className="text-display-lg">{committee.name}</h1>
        </div>
      </div>
      {term ? (
        <>
          <p className="text-tinta-suave">{term.code}</p>
          <Viability committeeId={committee.id} termId={term.id} />
          <MissingRoles committee={committee} termId={term.id} />
        </>
      ) : null}
      {children}
    </header>
  );
}

async function Viability({ committeeId, termId }: { committeeId: string; termId: string }) {
  const row = (await listCommitteeViability(termId)).find(
    (item) => item.committeeId === committeeId,
  );
  if (!row) return null;
  const labels = tLabels("T-2264", VIABILITY_ALERTS);
  // Los cargos obligatorios tienen su propio aviso, con el nombre del cargo.
  const alerts = row.alerts.filter((alert) => alert !== "MISSING_REQUIRED");
  return (
    <>
      {row.status === "ON_TRIAL" && row.trialEndsOn ? (
        <Insignia background="sky">{t("T-2265", { fecha: formatDay(row.trialEndsOn) })}</Insignia>
      ) : null}
      {alerts.length > 0 ? (
        <ul className="flex list-none flex-wrap gap-2 p-0">
          {alerts.map((alert) => (
            <li key={alert}>
              <Insignia background="naranja">{labels[alert] ?? alert}</Insignia>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

async function MissingRoles({
  committee,
  termId,
}: {
  committee: InternalCommittee;
  termId: string;
}) {
  const row = (await listCommitteesMissingRequiredRoles(termId)).find(
    (item) => item.committee.id === committee.id,
  );
  if (!row || row.missing.length === 0) return null;
  return (
    <ul className="flex list-none flex-wrap gap-2 p-0">
      {row.missing.map((role) => (
        <li key={role.roleCode}>
          <Insignia background="naranja">
            {t("T-2175", { comité: committee.name, cargo: role.roleLabel })}
          </Insignia>
        </li>
      ))}
    </ul>
  );
}
