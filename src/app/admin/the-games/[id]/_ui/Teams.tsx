import {
  type CaptainRow,
  hubAddress,
  type RegistrationCandidate,
  type TeamRow,
} from "@/modules/competition";
import { ImportarCapitanes } from "@/modules/competition/components/ImportarCapitanes";
import { TarjetasCodigo } from "@/modules/competition/components/TarjetasCodigo";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { HeadCells } from "../../../_kit/table";
import { importCaptainsAction, issueCodesAction } from "../actions";
import {
  OperationForm,
  type PanelContext,
  Section,
  Submit,
  TeamChip,
  VisibilityForm,
} from "./shared";

// Los equipos con sus códigos y capitanes (ADR-089). De la inscripción solo se ve el nombre del equipo.
// De los capitanes, la operación ve el nombre y el celular; cargarlos, publicarlos y borrarlos es de
// ADMIN (ADR-095).

/** El celular como se lee en voz alta: 300 123 4567. */
function phoneLabel(phone: string): string {
  return `${phone.slice(0, 3)} ${phone.slice(3, 6)} ${phone.slice(6)}`;
}

function TeamCaptains({ list }: { list: CaptainRow[] }) {
  if (list.length === 0) return <>—</>;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {list.map((captain) => (
        <li key={captain.position}>
          <span>{captain.name}</span>
          {captain.phone ? (
            <>
              {" · "}
              <a
                href={`tel:+57${captain.phone}`}
                className="whitespace-nowrap tabular-nums underline"
              >
                <span className="sr-only">{t("T-3035", { nombre: captain.name })} </span>
                {phoneLabel(captain.phone)}
              </a>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function TeamTable({
  context,
  teams,
  captains,
}: {
  context: PanelContext;
  teams: TeamRow[];
  captains: CaptainRow[];
}) {
  const [activo, retirado] = tList("T-2812");
  const [conCodigo, sinCodigo, bloqueado] = tList("T-2817");
  const [retirar, reactivar] = tList("T-2822");
  const codeState = (team: TeamRow) => {
    if (team.codeLocked) return bloqueado;
    return team.hasCode ? conCodigo : sinCodigo;
  };
  return (
    <table className="admin-data-table w-full text-left text-sm">
      <thead>
        <tr>
          <HeadCells columns={tList("T-2811")} look="bare" />
          <th scope="col" className="py-2">
            {t("T-3015")}
          </th>
          <th scope="col" className="py-2">
            {t("T-3121")}
          </th>
          <th scope="col" className="py-2">
            <span className="sr-only">{retirar}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {teams.map((team) => (
          <tr key={team.id} className="border-t border-borde">
            <td className="py-2 tabular-nums">{team.number}</td>
            <td className="py-2">
              <TeamChip team={team} />
            </td>
            <td className="py-2 font-mono text-xs">{team.color ?? "—"}</td>
            <td className="py-2">{team.status === "ACTIVE" ? activo : retirado}</td>
            <td className="py-2">{codeState(team)}</td>
            <td className="py-2">
              <TeamCaptains list={captains.filter((captain) => captain.teamId === team.id)} />
            </td>
            <td className="py-2 text-xs">
              {team.hubTermsVersion && team.hubTermsAcceptedAt
                ? t("T-3122", {
                    version: team.hubTermsVersion,
                    fecha: formatDateTime(team.hubTermsAcceptedAt),
                  })
                : t("T-3123")}
            </td>
            <td className="py-2">
              <OperationForm
                context={context}
                operation="team-status"
                hidden={{
                  teamId: team.id,
                  status: team.status === "ACTIVE" ? "WITHDRAWN" : "ACTIVE",
                }}
              >
                <Submit>{team.status === "ACTIVE" ? retirar : reactivar}</Submit>
              </OperationForm>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Los capitanes de la edición, solo para ADMIN: publicarlos, borrarlos y cargarlos desde la hoja. */
function CaptainsAdmin({
  context,
  captains,
  published,
}: {
  context: PanelContext;
  captains: CaptainRow[];
  published: boolean;
}) {
  const [publicada, oculta] = tList("T-3030");
  const teamCount = new Set(captains.map((captain) => captain.teamId)).size;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-titulo-md">{t("T-3015")}</h3>
      {captains.length > 0 ? (
        <p>{t("T-3028", { capitanes: captains.length, equipos: teamCount })}</p>
      ) : null}
      <p className="max-w-prose">
        {published ? publicada : oculta} <span className="text-tinta-suave">{t("T-3034")}</span>
      </p>
      <div className="flex flex-wrap gap-3">
        <VisibilityForm
          context={context}
          operation="captains-visibility"
          visible={published}
          labels={tList("T-3031")}
        />
        {captains.length > 0 ? (
          <OperationForm context={context} operation="clear-captains">
            <Submit variant="calido">{t("T-3032")}</Submit>
          </OperationForm>
        ) : null}
      </div>
      <ImportarCapitanes
        competitionId={context.competitionId}
        action={importCaptainsAction}
        labels={{
          title: t("T-3017"),
          help: t("T-3016"),
          sheet: t("T-3018"),
          submit: t("T-3019"),
          pending: t("T-3020"),
          blocked: t("T-2924"),
          more: t("T-2922"),
        }}
      />
    </div>
  );
}

/** Las inscripciones que todavía no tienen equipo, cada una con el nombre y el número propuestos. */
function PendingRegistrations({
  context,
  candidates,
  nextNumber,
}: {
  context: PanelContext;
  candidates: RegistrationCandidate[];
  nextNumber: number;
}) {
  const [numero, nombre] = tList("T-2811");
  const pending = candidates.filter((candidate) => candidate.teamId === null);
  if (pending.length === 0) return <p className="text-tinta-suave">—</p>;
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
      {pending.map((candidate, index) => (
        <li key={candidate.submissionId} className="py-3">
          <OperationForm
            context={context}
            operation="create-team"
            hidden={{ submissionId: candidate.submissionId }}
            className="flex flex-wrap items-end gap-3"
          >
            <Campo id={`cand-name-${index}`} label={nombre}>
              <input
                id={`cand-name-${index}`}
                name="name"
                required
                maxLength={60}
                className={inputClass}
                defaultValue={candidate.teamName}
              />
            </Campo>
            <Campo id={`cand-number-${index}`} label={numero}>
              <input
                id={`cand-number-${index}`}
                name="number"
                type="number"
                min={1}
                max={99}
                required
                className={`${inputClass} w-24`}
                defaultValue={nextNumber + index}
              />
            </Campo>
            <Submit>{t("T-2815")}</Submit>
          </OperationForm>
        </li>
      ))}
    </ul>
  );
}

export function Equipos({
  context,
  teams,
  candidates,
  hasForm,
  captains,
  showCaptains,
  isAdmin,
}: {
  context: PanelContext;
  teams: TeamRow[];
  candidates: RegistrationCandidate[];
  hasForm: boolean;
  captains: CaptainRow[];
  showCaptains: boolean;
  isAdmin: boolean;
}) {
  const columns = tList("T-2811");
  const [emitirFaltantes, emitirTodos] = tList("T-2818");
  const nextNumber = Math.max(0, ...teams.map((team) => team.number)) + 1;
  const hub = hubAddress();
  return (
    <Section title={tList("T-2805")[1]}>
      {teams.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2888")}</p>
      ) : (
        <TeamTable context={context} teams={teams} captains={captains} />
      )}

      {isAdmin && teams.length > 0 ? (
        <CaptainsAdmin context={context} captains={captains} published={showCaptains} />
      ) : null}

      <h3 className="text-titulo-md">{t("T-2813")}</h3>
      <OperationForm
        context={context}
        operation="create-team"
        className="grid max-w-3xl grid-cols-1 items-end gap-3 sm:grid-cols-[6rem_1fr_8rem_auto]"
      >
        <Campo id="team-number" label={columns[0]}>
          <input
            id="team-number"
            name="number"
            type="number"
            min={1}
            max={99}
            required
            className={inputClass}
            defaultValue={nextNumber}
          />
        </Campo>
        <Campo id="team-name" label={columns[1]}>
          <input id="team-name" name="name" required maxLength={60} className={inputClass} />
        </Campo>
        <Campo id="team-color" label={columns[2]}>
          <input id="team-color" name="color" type="color" className={`${inputClass} h-11`} />
        </Campo>
        <Submit variant="primario">{t("T-2813")}</Submit>
      </OperationForm>

      <h3 className="text-titulo-md">{t("T-2814")}</h3>
      {hasForm ? (
        <PendingRegistrations context={context} candidates={candidates} nextNumber={nextNumber} />
      ) : (
        <p className="text-tinta-suave">{t("T-2816")}</p>
      )}

      <h3 className="text-titulo-md">{columns[4]}</h3>
      <TarjetasCodigo
        competitionId={context.competitionId}
        action={issueCodesAction}
        labels={{
          missing: emitirFaltantes,
          all: emitirTodos,
          warning: t("T-2819"),
          card: t("T-2820", { n: "{n}", nombre: "{nombre}" }),
          print: t("T-2821"),
          pending: t("T-1501"),
          ...(hub ? { hub: t("T-3039", { direccion: hub }) } : {}),
        }}
      />
    </Section>
  );
}
