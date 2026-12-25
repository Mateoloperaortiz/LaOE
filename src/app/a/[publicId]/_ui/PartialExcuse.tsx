import type { CheckIn } from "@/app/_reads/check-in";
import { excuseCell } from "@/modules/participation/admin";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Quien fue a una sola lista ve su excusa: pedirla, o seguir la que ya pidió. */
export function PartialExcuse({ checkIn }: { checkIn: CheckIn }) {
  const { existing, excuseState, excuseLink } = checkIn;
  if (existing?.attendanceExtent !== "PARTIAL") return null;
  return (
    <>
      <p className="text-base">
        {t("T-3581")}: {excuseCell(existing, excuseState?.status)}
      </p>
      <Link href={excuseLink.href} className="boton-primario">
        {excuseLink.label}
      </Link>
    </>
  );
}
