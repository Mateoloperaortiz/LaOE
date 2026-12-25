import { SectionNav } from "@/shared/admin-kit/SectionNav";
import { t } from "@/shared/copy";
import { TABS, type Tab, tabLabels } from "./etiquetas";

export function Pestanas({ personId, active }: { personId: string; active: Tab }) {
  const labels = tabLabels();
  return (
    <SectionNav
      label={labels.resumen}
      selectLabel={t("T-1502")}
      active={active}
      options={TABS.map((tab) => ({
        value: tab,
        label: labels[tab],
        href: `/admin/personas/${personId}?pestana=${tab}`,
      }))}
    />
  );
}
