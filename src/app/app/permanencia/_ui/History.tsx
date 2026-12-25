import type { listInteractions } from "@/modules/crm";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

type Interaction = Awaited<ReturnType<typeof listInteractions>>[number];

export function History({ interactions }: { interactions: Interaction[] }) {
  return (
    <section aria-labelledby="historial" className="flex flex-col gap-3">
      <h2 id="historial" className="text-display-md">
        {t("T-697")}
      </h2>
      <ul className="flex list-none flex-col gap-2 p-0">
        {interactions.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap justify-between gap-2 border-borde border-t py-2 text-sm"
          >
            <span>{item.summary}</span>
            <span className="text-tinta-suave">{formatDateTime(item.occurredAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
