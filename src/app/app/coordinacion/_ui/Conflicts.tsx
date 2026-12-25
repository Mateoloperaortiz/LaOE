import type { reportedConflictsFor, weeklyScheduleConflicts } from "@/modules/participation";
import { boardSeatLabel } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { reportConflictAction, resolveConflictAction } from "../actions";
import { LabeledText } from "./LabeledText";

/** Un cruce de la semana que todavía no se ha enviado. */
export function PendingConflict({
  conflict,
  day,
}: {
  conflict: Awaited<ReturnType<typeof weeklyScheduleConflicts>>[number];
  day: string;
}) {
  const [, , , , attempts, send] = tList("T-5195");
  return (
    <form action={reportConflictAction} className="grid gap-2 rounded-tarjeta bg-superficie p-4">
      <h3>
        {conflict.firstTitle} · {conflict.secondTitle}
      </h3>
      <p>
        {formatDateTime(conflict.startsAt)} – {formatDateTime(conflict.endsAt)} ·{" "}
        {boardSeatLabel(conflict.seat)}
      </p>
      <input type="hidden" name="fecha" value={day} />
      <input type="hidden" name="pairKey" value={conflict.pairKey} />
      <LabeledText label={attempts} name="attempts" required minLength={3} maxLength={2000} />
      <button type="submit" className="boton-secundario justify-self-start">
        {send}
      </button>
    </form>
  );
}

export function ReportedConflict({
  conflict,
  day,
}: {
  conflict: Awaited<ReturnType<typeof reportedConflictsFor>>[number];
  day: string;
}) {
  const [, , , , , , , resolution, saveResolution, pending, resolved] = tList("T-5195");
  const [closedLabel, closedText] = tList("T-5210");
  return (
    <article id={conflict.id} className="grid gap-2 rounded-tarjeta bg-superficie p-4">
      <h4>
        {conflict.firstTitle} · {conflict.secondTitle}
      </h4>
      <p>
        {!conflict.resolvedAt ? pending : conflict.resolvedById ? resolved : closedLabel} ·{" "}
        {boardSeatLabel(conflict.seat)} · {formatDateTime(conflict.startsAt)} –{" "}
        {formatDateTime(conflict.endsAt)}
      </p>
      <p>
        {conflict.requesterName} · {conflict.attempts}
      </p>
      {conflict.resolvedAt && !conflict.resolvedById && (
        <p>
          {closedText} · {formatDateTime(conflict.resolvedAt)}
        </p>
      )}
      {conflict.resolvedAt && conflict.resolvedById && (
        <p>
          {conflict.resolvedByName} · {boardSeatLabel(conflict.seat, conflict.resolvedAs)} ·{" "}
          {formatDateTime(conflict.resolvedAt)}
          <br />
          {conflict.resolution}
        </p>
      )}
      {!conflict.resolvedAt && conflict.canResolve && (
        <form action={resolveConflictAction} className="grid gap-2">
          <input type="hidden" name="id" value={conflict.id} />
          <input type="hidden" name="fecha" value={day} />
          <LabeledText
            label={resolution}
            name="resolution"
            required
            minLength={3}
            maxLength={2000}
          />
          <button type="submit" className="boton-primario justify-self-start">
            {saveResolution}
          </button>
        </form>
      )}
    </article>
  );
}
