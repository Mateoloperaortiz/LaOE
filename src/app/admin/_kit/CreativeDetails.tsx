import type { listCreativeApprovals } from "@/modules/comms";
import { boardApprovalLabel, boardSeatLabel } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

export function CreativeDetails({
  piece,
}: {
  piece: Awaited<ReturnType<typeof listCreativeApprovals>>[number];
}) {
  const [, , channel, , file] = tList("T-5178");
  const [, , , author] = tList("T-5085");
  return (
    <div className="grid gap-2 text-sm">
      <p>
        {piece.committeeName} · {channel} · {piece.channel ?? tList("T-5181")[0]}
      </p>
      <p>
        {author} · {piece.requestedByName ?? "—"} · {formatDateTime(piece.requestedAt)}
      </p>
      {piece.caption && <p className="whitespace-pre-wrap break-words">{piece.caption}</p>}
      <a href={`/api/piezas/${piece.id}`} download>
        {file} · {piece.fileName}
      </a>
      {piece.decidedAt && (
        <p>
          {boardApprovalLabel(piece.status)} · {piece.decidedByName ?? "—"} ·{" "}
          {boardSeatLabel("VP_COMMUNICATIONS", piece.decidedAs)} · {formatDateTime(piece.decidedAt)}
        </p>
      )}
      {piece.decisionNote && <p>{piece.decisionNote}</p>}
      {piece.publishedAt && (
        <p>
          {tList("T-5182")[4]} · {piece.publishedByName ?? "—"} ·{" "}
          {formatDateTime(piece.publishedAt)}
        </p>
      )}
    </div>
  );
}
