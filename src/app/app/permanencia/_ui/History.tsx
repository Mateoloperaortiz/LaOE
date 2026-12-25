import type { listInteractions } from "@/modules/crm";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { Section } from "../../_ui/Section";

type Interaction = Awaited<ReturnType<typeof listInteractions>>[number];

export function History({ interactions }: { interactions: Interaction[] }) {
  return (
    <Section id="historial" title={t("T-697")} gap={3} display>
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
    </Section>
  );
}
