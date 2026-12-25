import type { getOnboarding } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Section } from "../../_ui/Section";

type Step = Awaited<ReturnType<typeof getOnboarding>>[number];

export function PendingSteps({ steps }: { steps: Step[] }) {
  return (
    <Section id="onboarding" title={t("T-066")} display>
      <ul className="flex list-none flex-wrap gap-2 p-0">
        {steps.map((step) => (
          <li key={step.key}>
            <Insignia background="paper">{step.label}</Insignia>
          </li>
        ))}
      </ul>
      <Link href="/app" className="self-start underline">
        {tList("T-061")[0]}
      </Link>
    </Section>
  );
}
