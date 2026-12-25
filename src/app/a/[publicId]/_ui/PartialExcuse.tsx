import { excuseCell } from "@/modules/participation/admin";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import type { CheckIn } from "../view";

/** Quien fue a una sola lista ve su excusa: pedirla, o seguir la que ya pidió. */
export function PartialExcuse({ occasionId, checkIn }: { occasionId: string; checkIn: CheckIn }) {
  const { existing, excuseState, offerExcuse } = checkIn;
  if (existing?.attendanceExtent !== "PARTIAL") return null;
  return (
    <>
      <p className="text-base">
        {t("T-3581")}: {excuseCell(existing, excuseState?.status)}
      </p>
      <Link
        href={
          offerExcuse
            ? `/app/solicitudes?tipo=excusa&ocasion=${encodeURIComponent(occasionId)}`
            : "/app/solicitudes#solicitudes"
        }
        className="boton-primario"
      >
        {t(offerExcuse ? "T-3584" : "T-3589")}
      </Link>
    </>
  );
}
