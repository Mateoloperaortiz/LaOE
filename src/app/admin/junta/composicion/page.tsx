import type { Metadata } from "next";
import { PlainTable } from "@/app/admin/_kit/table";
import { resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { APPOINTMENT_KINDS } from "@/modules/people";
import { BOARD_COMMITTEE_STATES, boardComposition } from "@/modules/permanence";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { Banner } from "@/shared/ui/Banner";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

// La junta del semestre y sus comités de trabajo (ADR-194): solo ADMIN, porque lleva nombres; el
// panel de la junta (`/admin/junta`) sigue siendo de agregados para BOARD (ADR-036).

const [title] = tList("T-5078");
export const metadata: Metadata = { title };

const STATE_TONE = {
  OK: "exito",
  MISSING: "error",
  NO_LEADER: "aviso",
  OTHER_LEADER: "aviso",
} as const;

type Seat = Awaited<ReturnType<typeof boardComposition>>["seats"][number];

const CELL = "py-2 pr-3 align-top";

function Holders({ holders }: { holders: Seat["holders"] }) {
  const [vacant, inactive] = tList("T-5081");
  if (holders.length === 0) {
    return (
      <Badge tone="error" className="whitespace-nowrap">
        {vacant}
      </Badge>
    );
  }
  return (
    <ul className="flex list-none flex-col gap-1 p-0">
      {holders.map((holder) => (
        <li key={holder.personId} className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/personas/${holder.personId}`} className="underline">
            {holder.name}
          </Link>
          {holder.operational ? null : (
            <Badge tone="aviso" className="whitespace-nowrap">
              {inactive}
            </Badge>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Un cargo de la junta, quién lo ocupa y el comité de trabajo que le corresponde. */
function SeatRow({ seat }: { seat: Seat }) {
  const [committee] = seat.committees;
  const name = committee ? `${committee.name} (${committee.code})` : "—";
  return (
    <tr className="border-borde border-t">
      <th scope="row" className={`${CELL} text-left font-semibold`}>
        {tLabels("T-444", APPOINTMENT_KINDS)[seat.kind]}
      </th>
      <td className={CELL}>
        <Holders holders={seat.holders} />
      </td>
      <td className={CELL}>
        {committee?.groupId ? (
          <Link href={`/admin/permanencia/grupos/${committee.groupId}`} className="underline">
            {name}
          </Link>
        ) : (
          name
        )}
      </td>
      <td className={CELL}>
        {committee?.leader ? (
          <Link href={`/admin/personas/${committee.leader.personId}`} className="underline">
            {committee.leader.name}
          </Link>
        ) : (
          "—"
        )}
      </td>
      <td className={CELL}>
        {committee ? (
          <Badge tone={STATE_TONE[committee.state]} className="whitespace-nowrap">
            {tLabels("T-5080", BOARD_COMMITTEE_STATES)[committee.state]}
          </Badge>
        ) : null}
      </td>
    </tr>
  );
}

export default async function Page({ searchParams }: PageProps<"/admin/junta/composicion">) {
  await requireAdminActor("/admin/junta/composicion");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  const [heading, intro] = tList("T-5078");
  const [, , unaCosa, variasCosas, alDia, sembrar] = tList("T-5081");
  if (!term) {
    return <ScreenHeader title={heading} description={t("T-827")} />;
  }
  const { seats, issues } = await boardComposition(term.id);
  const missing = seats.some((seat) => seat.committees.some((item) => item.state === "MISSING"));

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={heading}
        description={intro}
        actions={
          <TermFilter
            action="/admin/junta/composicion"
            label={tList("T-570")[0]}
            term={term}
            terms={terms}
          />
        }
      />
      {issues === 0 ? (
        <Banner tone="exito" title={alDia} />
      ) : (
        <Banner
          tone="aviso"
          title={issues === 1 ? unaCosa : variasCosas.replace("{n}", String(issues))}
        >
          {missing ? (
            <Link href="/admin/permanencia/grupos" className="underline">
              {sembrar}
            </Link>
          ) : null}
        </Banner>
      )}
      <PlainTable label={heading} columns={tList("T-5079")} look="tight">
        {seats.map((seat) => (
          <SeatRow key={seat.kind} seat={seat} />
        ))}
      </PlainTable>
    </div>
  );
}
