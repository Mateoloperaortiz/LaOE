import type { Actor } from "@/modules/identity";
import type { Logistics } from "@/shared/lib/mobile-logistics";
import { adminRequestActions, adminRequests } from "./admin-requests";
import { fieldActions, fieldScreen } from "./field";
import { availabilityActions, availabilityScreen } from "./logistics-availability";
import { inventoryActions, inventoryScreen } from "./logistics-inventory";
import type { MobileScreen } from "./model";
import { consoleActions } from "./occasion-actions";
import { occasionConsole } from "./occasion-console";
export const logisticsActions = {
  ...availabilityActions,
  ...inventoryActions,
  ...fieldActions,
  ...consoleActions,
  ...adminRequestActions,
};
export async function resolveLogisticsScreen(
  actor: Actor,
  url: URL,
): Promise<(MobileScreen & { logistics?: Logistics }) | null> {
  const consoleId = /^\/admin\/ocasiones\/([a-z0-9-]{1,64})$/.exec(url.pathname)?.[1];
  if (consoleId) return occasionConsole(actor, consoleId, url);
  if (url.pathname === "/admin/solicitudes") return adminRequests(actor, url);
  if (url.pathname.startsWith("/admin/")) return fieldScreen(actor, url);
  if (url.pathname === "/app/inventario") return inventoryScreen(actor, url);
  return availabilityScreen(actor, url);
}
