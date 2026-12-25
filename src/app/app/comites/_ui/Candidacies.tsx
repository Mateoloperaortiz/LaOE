import {
  APPOINTMENT_KINDS,
  boardApprovalLabel,
  type listInternalCommittees,
  type myCandidacies,
} from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Field, Select } from "@/shared/ui/Field";
import { requestCandidacyAction } from "../actions";

type MyCandidacies = Awaited<ReturnType<typeof myCandidacies>>;
type Committee = Awaited<ReturnType<typeof listInternalCommittees>>[number];

/** Las postulaciones a cargos de comité: el formulario mientras haya cargos abiertos y lo ya enviado. */
export function Candidacies({
  candidacies,
  committees,
  error,
  saved,
}: {
  candidacies: MyCandidacies;
  committees: Committee[];
  error: string;
  saved: boolean;
}) {
  if (candidacies.roles.length === 0 && candidacies.history.length === 0) return null;
  const [heading, , , , , history] = tList("T-5154");
  return (
    <section id="postulaciones" className="mt-6 flex flex-col gap-4">
      <h2 className="titulo-seccion">{heading}</h2>
      {error ? (
        <Banner tone="error" title={error} />
      ) : saved ? (
        <Banner tone="exito" title={t("T-4302")} />
      ) : null}
      {candidacies.roles.length > 0 && candidacies.term && (
        <CandidacyForm
          termId={candidacies.term.id}
          roles={candidacies.roles}
          committees={committees}
        />
      )}
      {candidacies.history.length > 0 && (
        <>
          <h3>{history}</h3>
          <ul>
            {candidacies.history.map((row) => (
              <PastCandidacy key={row.id} candidacy={row} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function CandidacyForm({
  termId,
  roles,
  committees,
}: {
  termId: string;
  roles: MyCandidacies["roles"];
  committees: Committee[];
}) {
  const [, intro, committeeLabel, roleLabel, submit] = tList("T-5154");
  return (
    <form action={requestCandidacyAction} className="flex flex-col items-start gap-3">
      <p>{intro}</p>
      <input type="hidden" name="termId" value={termId} />
      <Field id="postulacion-comite" label={committeeLabel}>
        <Select id="postulacion-comite" name="committeeId" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          {committees.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="postulacion-cargo" label={roleLabel}>
        <Select id="postulacion-cargo" name="roleCode" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          {roles.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit">{submit}</Button>
    </form>
  );
}

function PastCandidacy({ candidacy }: { candidacy: MyCandidacies["history"][number] }) {
  const reason = tList("T-5154")[6];
  const [expiredLabel] = tList("T-5205");
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  return (
    <li>
      {candidacy.committeeName} · {candidacy.roleLabel} · {formatDate(candidacy.requestedAt)} ·{" "}
      {candidacy.expired ? expiredLabel : boardApprovalLabel(candidacy.status)}
      {candidacy.decidedAt && (
        <p>
          {candidacy.decidedByName ?? "—"} ·{" "}
          {candidacy.decidedAs === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_GH} ·{" "}
          {formatDate(candidacy.decidedAt)}
        </p>
      )}
      {candidacy.decisionNote && (
        <p>
          {reason}: {candidacy.decisionNote}
        </p>
      )}
    </li>
  );
}
