import { RecordButton } from "@/app/admin/_kit/RecordForm";
import type { CheckInRow } from "@/modules/participation";
import { personNameOf } from "@/modules/people";
import { t } from "@/shared/copy";
import { approveAllAction } from "../actions";
import { DecideCheckIn } from "./DecideCheckIn";

/** Los registros por aprobar, uno a uno o todos de una vez. */
export function PendingCheckIns({
  occasionId,
  pending,
  people,
}: {
  occasionId: string;
  pending: CheckInRow[];
  people: ReadonlyMap<string, { fullName: string }>;
}) {
  return (
    <section aria-label={t("T-591")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-display-md">{t("T-591")}</h2>
        <RecordButton action={approveAllAction} hidden={{ occasionId }} className="boton-primario">
          {t("T-593")}
        </RecordButton>
      </div>
      <ul className="flex list-none flex-col gap-2 p-0">
        {pending.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borde bg-fondo px-4 py-2"
          >
            <span className="font-semibold">{personNameOf(people, item.personId)}</span>
            <div className="flex gap-2">
              <DecideCheckIn
                checkIn={item}
                decision="APPROVE"
                className="boton-primario min-h-9 px-4 py-1 text-sm"
              />
              <DecideCheckIn
                checkIn={item}
                decision="REJECT"
                className="boton-secundario min-h-9 px-4 py-1 text-sm"
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
