import { listRecognitionsFor, type RecognitionView } from "@/modules/crm";
import {
  committeeRolesLabel,
  type HonoraryEligibility,
  honoraryEligibility,
  honoraryFacts,
  type MyMembershipView,
  type Person360,
} from "@/modules/people";
import { statusLabel } from "@/modules/people/admin";
import { listWorkCommitteeTermIds } from "@/modules/permanence";
import { Bloque } from "@/shared/admin-kit/AdminFields";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { MinusIcon } from "@/shared/ui/icons/MinusIcon";
import { TransferIcon } from "@/shared/ui/icons/TransferIcon";
import { civilDate } from "../../_ui/civil-date";
import { Cargos } from "./Cargos";
import { PanelLink } from "./PanelLink";
import { liveMembership, personHref } from "./person";
import { Sanciones } from "./Sanciones";

export async function TabMembresia({ data, my }: { data: Person360; my: MyMembershipView }) {
  const personId = data.person.id;
  const [facts, workCommitteeTermIds, recognitions] = await Promise.all([
    honoraryFacts(personId),
    listWorkCommitteeTermIds(personId),
    listRecognitionsFor(personId),
  ]);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <StatusHistory data={data} />
      <TermCommittees data={data} my={my} />
      <Cargos data={data} my={my} />
      <Condition data={data} />
      <Honorary honorary={honoraryEligibility({ ...facts, workCommitteeTermIds })} />
      <Recognitions
        personId={personId}
        recognitions={recognitions}
        canAward={liveMembership(data) !== null}
      />
      <Sanciones sanctions={data.sanctions} />
    </div>
  );
}

function StatusHistory({ data: { membership, events } }: { data: Person360 }) {
  return (
    <Bloque titulo={tList("T-443")[0]}>
      {membership?.status === "ON_LEAVE" && membership.leaveUntil ? (
        <p className="text-sm font-semibold">
          {t("T-2280", {
            fecha: civilDate(membership.leaveUntil),
          })}
        </p>
      ) : null}
      {events.length === 0 ? (
        <p className="text-sm text-tinta-suave">—</p>
      ) : (
        <ol className="flex list-none flex-col gap-2 p-0 text-sm">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-baseline gap-2">
              <span className="text-tinta-suave">{formatDateTime(event.at)}</span>
              <span className="font-semibold">
                {event.fromStatus ? statusLabel(event.fromStatus) : "—"} →{" "}
                {statusLabel(event.toStatus)}
              </span>
              {event.reason ? <span>· {event.reason}</span> : null}
              <span className="text-tinta-suave">· {event.actorName ?? t("T-515")}</span>
            </li>
          ))}
        </ol>
      )}
    </Bloque>
  );
}

function TermCommittees({ data, my }: { data: Person360; my: MyMembershipView }) {
  const personId = data.person.id;
  return (
    <Bloque titulo={tList("T-443")[1]}>
      {!data.membership && data.person.kind === "STUDENT" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-tinta-suave">{t("T-1053")}</p>
          <Link
            href={personHref(personId, "membresia", { accion: "alta" })}
            className="boton-calido min-h-9 px-4 py-1 text-sm"
          >
            {t("T-983")}
          </Link>
        </div>
      ) : null}
      {my.term && data.membership ? (
        <PanelLink href={personHref(personId, "membresia", { accion: "comites" })}>
          {t("T-448", { término: my.term.code })}
        </PanelLink>
      ) : null}
      {data.committeesByTerm.length === 0 ? (
        <p className="text-sm text-tinta-suave">{t("T-402")}</p>
      ) : (
        data.committeesByTerm.map((group) => (
          <div key={group.termId} className="flex flex-col gap-1">
            <p className="font-semibold">{group.termCode}</p>
            <ul className="flex list-none flex-wrap gap-2 p-0">
              {group.items.map((item) => (
                <li key={item.id}>
                  <Insignia fondo={item.leftAt ? "paper" : item.isLeadership ? "naranja" : "sky"}>
                    {item.committeeName} · {committeeRolesLabel(item.roles, item.roleLabel)}
                    {item.transferredIn ? <TransferIcon label={t("T-2672")} /> : null}
                    {item.leftAt ? ` · ${formatDate(item.leftAt)}` : ""}
                  </Insignia>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </Bloque>
  );
}

/** La condición de cada semestre (ADR-056): prueba, reporte como veterano y verificación académica. */
function Condition({ data }: { data: Person360 }) {
  const personId = data.person.id;
  return (
    <Bloque titulo={tList("T-443")[3]}>
      {liveMembership(data) ? (
        <PanelLink href={personHref(personId, "membresia", { accion: "condicion" })}>
          {t("T-2142")}
        </PanelLink>
      ) : null}
      {data.probation.length === 0 ? (
        <p className="text-sm text-tinta-suave">—</p>
      ) : (
        <ul className="flex list-none flex-col gap-1 p-0 text-sm">
          {data.probation.map((item) => (
            <li key={`${item.termId}:${item.committeeId ?? ""}`}>
              {item.probation ? <Insignia fondo="naranja">{tList("T-449")[0]}</Insignia> : null}
              {item.reportAsVeteran ? <Insignia fondo="sky">{t("T-2262")}</Insignia> : null}
              {item.resumedNew && !item.reportAsVeteran ? (
                <Insignia fondo="sky">{t("T-2333")}</Insignia>
              ) : null}
              {item.resumedTransfer ? <Insignia fondo="sky">{t("T-2335")}</Insignia> : null}
              {item.academicVerifiedOn ? (
                <Insignia fondo="paper">
                  {t("T-2314", {
                    fecha: civilDate(item.academicVerifiedOn),
                  })}
                </Insignia>
              ) : null}{" "}
              {item.termCode}
              {item.committeeName ? ` · ${item.committeeName}` : ""}
              {item.reason ? ` · ${item.reason}` : ""}
            </li>
          ))}
        </ul>
      )}
    </Bloque>
  );
}

function Honorary({ honorary }: { honorary: HonoraryEligibility }) {
  const [titulo, ayuda] = tList("T-2315");
  const requisitos = tList("T-2316");
  const [, elegible, noElegible] = tList("T-2317");
  const [cumple, noCumple] = tList("T-2671");
  return (
    <Bloque titulo={titulo}>
      <p className="text-sm text-tinta-suave">{ayuda}</p>
      <p className="text-sm font-semibold">
        {t("T-2317", { n: honorary.metCount, m: honorary.items.length }).split(" · ")[0]}{" "}
        <Insignia fondo={honorary.eligible ? "azul" : "paper"}>
          {honorary.eligible ? elegible : noElegible}
        </Insignia>
      </p>
      <ul className="flex list-none flex-col gap-1 p-0 text-sm">
        {honorary.items.map((item, index) => (
          <li key={item.code} className="flex items-center gap-2">
            <Insignia fondo={item.met ? "azul" : "paper"}>
              {item.met ? (
                <CheckIcon label={cumple} stroke={2.5} />
              ) : (
                <MinusIcon label={noCumple} stroke={2.5} />
              )}
            </Insignia>
            <span>
              {requisitos[index] ?? item.code} · {item.count}
            </span>
          </li>
        ))}
      </ul>
    </Bloque>
  );
}

function Recognitions({
  personId,
  recognitions,
  canAward,
}: {
  personId: string;
  recognitions: RecognitionView[];
  canAward: boolean;
}) {
  const [titulo, vacio, destacado, otro, premio] = tList("T-2322");
  const kinds = { MEMBER_OF_MONTH: destacado, OE_AWARD: premio, OTHER: otro };
  return (
    <Bloque titulo={titulo}>
      {canAward ? (
        <PanelLink href={personHref(personId, "membresia", { accion: "premio" })}>
          {tList("T-2321")[4]}
        </PanelLink>
      ) : null}
      {recognitions.length === 0 ? (
        <p className="text-sm text-tinta-suave">{vacio}</p>
      ) : (
        <ul className="flex list-none flex-col gap-1 p-0 text-sm">
          {recognitions.map((item) => (
            <li key={item.id}>
              <span className="font-semibold">{item.title}</span> · {kinds[item.kind]} ·{" "}
              {formatDate(item.createdAt)}
            </li>
          ))}
        </ul>
      )}
    </Bloque>
  );
}
