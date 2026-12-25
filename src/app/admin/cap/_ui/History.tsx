import type { listCommitteeLog } from "@/modules/permanence";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { EmptyState } from "@/shared/ui/States";
import { type People, personName } from "./person-name";

/** La bitácora de lo más nuevo a lo más viejo; `labels` titula los planes del mes y las reuniones. */
export function History({
  id,
  title,
  empty,
  labels: [plan, meeting],
  log,
  people,
}: {
  id: string;
  title: string;
  empty: string;
  labels: readonly [plan: string, meeting: string];
  log: Awaited<ReturnType<typeof listCommitteeLog>>;
  people: People;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-display-md">
        {title}
      </h2>
      {log.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {log.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-2 border-l-2 border-borde pl-3">
              <p className="m-0 font-semibold">
                {entry.kind.endsWith("_PLAN")
                  ? plan.replace("{mes}", entry.month ?? "")
                  : meeting.replace(
                      "{fecha}",
                      formatDate(new Date(`${entry.occurredOn}T12:00:00Z`)),
                    )}
              </p>
              <p className="m-0 text-sm text-tinta-secundaria">
                {personName(people, entry.authorId)} · {formatDateTime(entry.updatedAt)}
              </p>
              <dl className="m-0 flex flex-col gap-1 text-sm">
                {entry.answers
                  .filter((item) => item.answer.length > 0)
                  .map((item) => (
                    <div key={item.question}>
                      <dt className="font-semibold">{item.question}</dt>
                      <dd className="m-0 whitespace-pre-line">{item.answer}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
