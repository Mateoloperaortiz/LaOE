import { utcToBogotaInput } from "@/shared/lib/dates";

const HOUR = 3_600_000;

/** La ventana que proponen los formularios: siete días desde la próxima hora en punto. */
export function defaultWindow() {
  const opens = Math.ceil(Date.now() / HOUR) * HOUR;
  return {
    opensAt: utcToBogotaInput(new Date(opens)),
    closesAt: utcToBogotaInput(new Date(opens + 7 * 24 * HOUR)),
  };
}
