import {
  type CommitteeRepresentationSummary,
  listCommitteeRepresentation,
} from "@/modules/participation";
import {
  type InternalCommittee,
  listRepresentatives,
  type RepresentativeView,
  type RosterMember,
} from "@/modules/people";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { setRepresentativesAction } from "../actions";

/** El titular y el suplente ante la Asamblea Directiva y cuánto se ha hecho representar (ADR-060). */
export async function Representation({
  committee,
  termId,
  members,
  canRoster,
}: {
  committee: InternalCommittee;
  termId: string;
  members: RosterMember[];
  canRoster: boolean;
}) {
  const [representatives, summaries] = await Promise.all([
    listRepresentatives(termId, committee.id),
    listCommitteeRepresentation(termId),
  ]);
  const summary = summaries.find((row) => row.committeeId === committee.id);
  const titular = representatives.find((item) => item.role === "TITULAR");
  const suplente = representatives.find((item) => item.role === "SUPLENTE");
  const [titularLabel, suplenteLabel] = tList("T-2246");
  const [sinRepresentante] = tList("T-2257");
  return (
    <section
      aria-labelledby="representacion-asamblea"
      className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
    >
      <h3 id="representacion-asamblea" className="text-display-md">
        {t("T-2247")}
      </h3>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2248")}</p>
      {summary && summary.assemblies > 0 ? <Record representation={summary} /> : null}
      {canRoster ? (
        <ActionForm action={setRepresentativesAction} className="flex flex-col gap-3">
          <AdminFormBody>
            <input type="hidden" name="slug" value={committee.slug} />
            <div className="grid gap-3 sm:grid-cols-2">
              <RepresentativeSelect
                name="titular"
                label={titularLabel}
                current={titular}
                members={members}
              />
              <RepresentativeSelect
                name="suplente"
                label={suplenteLabel}
                current={suplente}
                members={members}
              />
            </div>
            <AdminSubmitButton type="submit" className="boton-secundario self-start">
              {t("T-2256")}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      ) : (
        <p className="text-sm">
          {titularLabel}: {titular?.fullName ?? sinRepresentante} · {suplenteLabel}:{" "}
          {suplente?.fullName ?? sinRepresentante}
        </p>
      )}
    </section>
  );
}

function Record({ representation }: { representation: CommitteeRepresentationSummary }) {
  const ladderLabels = tList("T-2250");
  return (
    <p className="text-sm">
      {t("T-2258", {
        n: representation.represented,
        m: representation.assemblies,
        faltas: representation.unexcused,
        excusadas: representation.excused,
      })}{" "}
      <Insignia fondo={representation.ladder === 0 ? "paper" : "naranja"}>
        {ladderLabels[representation.ladder]}
      </Insignia>
      {representation.excusedOverflow ? (
        <span className="block text-xs text-oe-orange">{t("T-2251")}</span>
      ) : null}
    </p>
  );
}

function RepresentativeSelect({
  name,
  label,
  current,
  members,
}: {
  name: "titular" | "suplente";
  label: string;
  current: RepresentativeView | undefined;
  members: RosterMember[];
}) {
  return (
    <label className="flex flex-col gap-1 text-sm" htmlFor={`rep-${name}`}>
      {label}
      <select
        id={`rep-${name}`}
        name={name}
        defaultValue={current?.personId ?? ""}
        className={inputClass}
      >
        <option value="">{tList("T-2257")[0]}</option>
        {members
          .filter((member) => member.status === "ACTIVE")
          .map((member) => (
            <option key={member.personId} value={member.personId}>
              {member.fullName}
            </option>
          ))}
      </select>
    </label>
  );
}
