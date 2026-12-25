import type { Logistics } from "@/shared/lib/mobile-logistics";
import type { Section } from "../api";
import { AvailabilityView } from "./AvailabilityView";
import { ConsoleView } from "./ConsoleView";
import { HostView } from "./HostView";
import { InventoryView } from "./InventoryView";

export function LogisticsPanel({
  data,
  polls,
  open,
  reload,
}: {
  data: Logistics;
  polls?: Section;
  open: (href: string) => void;
  reload: () => void;
}) {
  if (data.kind === "console") return <ConsoleView key={data.id} data={data} reload={reload} />;
  if (data.kind === "host")
    return (
      <HostView key={data.occasionId + data.operatorId} data={data} open={open} reload={reload} />
    );
  if (data.kind === "availability")
    return (
      <AvailabilityView
        key={`${data.path}:${data.revision}`}
        data={data}
        polls={polls}
        open={open}
        reload={reload}
      />
    );
  return <InventoryView key={data.requestKey} data={data} open={open} reload={reload} />;
}
