import { SectionNav } from "@/shared/admin-kit/SectionNav";
import { t } from "@/shared/copy";
import { personHref } from "./person";
import { TABS, type Tab, tabLabels } from "./person-tabs";

export function PersonTabs({ personId, active }: { personId: string; active: Tab }) {
  const labels = tabLabels();
  return (
    <SectionNav
      label={labels.resumen}
      selectLabel={t("T-1502")}
      active={active}
      options={TABS.map((tab) => ({
        value: tab,
        label: labels[tab],
        href: personHref(personId, tab),
      }))}
    />
  );
}
