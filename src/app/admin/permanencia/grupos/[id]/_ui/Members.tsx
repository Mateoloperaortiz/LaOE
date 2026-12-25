import { FoundPeople } from "@/app/admin/_kit/FoundPeople";
import { EvaluationBadge, evaluatedBy } from "@/app/admin/permanencia/_ui/groups";
import type { searchMembersByName } from "@/modules/people";
import type { getGroupDetail } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { RecordButton } from "../../../../_kit/RecordForm";
import { PlainTable } from "../../../../_kit/table";
import { addMemberAction, removeMemberAction } from "../actions";

type Member = NonNullable<Awaited<ReturnType<typeof getGroupDetail>>>["members"][number];
type Candidate = Awaited<ReturnType<typeof searchMembersByName>>[number];

export function MembersTable({ groupId, members }: { groupId: string; members: Member[] }) {
  if (members.length === 0) return <p className="text-tinta-suave">{t("T-844")}</p>;
  return (
    <PlainTable label={tList("T-747")[0]} look="tight" columns={tList("T-749")} withActions>
      {members.map((member) => (
        <tr key={member.personId} className="border-borde border-t">
          <td className="py-2 pr-3 font-semibold">{member.name}</td>
          <td className="py-2 pr-3">{member.committees.join(" · ")}</td>
          <td className="py-2 pr-3">{formatDate(member.joinedAt)}</td>
          <td className="py-2 pr-3">
            <EvaluationBadge evaluation={member.evaluation} />
          </td>
          <td className="py-2 pr-3">
            {member.evaluatedAt ? evaluatedBy(member.evaluatedByName, member.evaluatedAt) : ""}
          </td>
          <td className="py-2 pr-3 text-tinta-suave">{member.note ?? ""}</td>
          <td className="py-2 text-right">
            <RecordButton
              action={removeMemberAction}
              hidden={{ groupId, personId: member.personId }}
              className="underline"
            >
              {tList("T-748")[1]}
            </RecordButton>
          </td>
        </tr>
      ))}
    </PlainTable>
  );
}

/** Lo que encontró la búsqueda por nombre, con el botón para agregar a quien no está. */
export function Candidates({
  groupId,
  q,
  members,
  candidates,
}: {
  groupId: string;
  q: string;
  members: Member[];
  candidates: Candidate[];
}) {
  const currentIds = new Set(members.map((member) => member.personId));
  return (
    <FoundPeople q={q} people={candidates}>
      {(candidate) => (
        <li
          key={candidate.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borde bg-fondo px-3 py-2"
        >
          <span className="font-semibold">{candidate.fullName}</span>
          {currentIds.has(candidate.id) ? (
            <span className="text-sm text-tinta-suave">
              {t("T-751", { nombre: candidate.fullName })}
            </span>
          ) : (
            <RecordButton
              action={addMemberAction}
              hidden={{ groupId, personId: candidate.id }}
              className="boton-calido min-h-9 px-3 py-1 text-sm"
            >
              {tList("T-748")[0]}
            </RecordButton>
          )}
        </li>
      )}
    </FoundPeople>
  );
}
