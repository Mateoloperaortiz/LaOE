import type { getOnboarding } from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

type Step = Awaited<ReturnType<typeof getOnboarding>>[number];

export function PendingSteps({ steps }: { steps: Step[] }) {
  return (
    <section aria-labelledby="onboarding" className="flex flex-col gap-2">
      <h2 id="onboarding" className="text-display-md">
        {t("T-066")}
      </h2>
      <ul className="flex list-none flex-wrap gap-2 p-0">
        {steps.map((step) => (
          <li key={step.key}>
            <Insignia fondo="paper">{step.label}</Insignia>
          </li>
        ))}
      </ul>
      <Link href="/app" className="self-start underline">
        {tList("T-061")[0]}
      </Link>
    </section>
  );
}
