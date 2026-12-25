import { canRegisterByHand } from "@/app/admin/ocasiones/[id]/_ui/ManualCheckIn";
import type { Actor } from "@/modules/identity";
import { canOpenOccasion, type OccasionListRow } from "@/modules/participation";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PrintButton } from "@/shared/ui/PrintButton";
import { lifecycleAction, rotatingAction } from "../actions";

function LifecycleButton({ occasionId, op }: { occasionId: string; op: "open" | "close" }) {
  const [open, close] = tList("T-589");
  return (
    <ActionForm action={lifecycleAction}>
      <AdminFormBody>
        <input type="hidden" name="occasionId" value={occasionId} />
        <input type="hidden" name="op" value={op} />
        <AdminSubmitButton
          type="submit"
          className={op === "open" ? "boton-calido" : "boton-secundario"}
        >
          {op === "open" ? open : close}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

function RotatingCodeButtons({ occasion }: { occasion: OccasionListRow }) {
  const [enable, rotate, disable] = tList("T-588");
  const ops = occasion.requireRotatingCode
    ? [
        { op: "rotate", label: rotate },
        { op: "disable", label: disable },
      ]
    : [{ op: "enable", label: enable }];
  return (
    <ActionForm action={rotatingAction} className="flex flex-wrap gap-2">
      <AdminFormBody>
        <input type="hidden" name="occasionId" value={occasion.id} />
        {ops.map(({ op, label }) => (
          <AdminSubmitButton
            key={op}
            type="submit"
            name="op"
            value={op}
            className="boton-secundario"
          >
            {label}
          </AdminSubmitButton>
        ))}
      </AdminFormBody>
    </ActionForm>
  );
}

/** Lo que se le puede hacer a la ocasión según su estado y quién la opera. */
export function OccasionActions({ occasion, actor }: { occasion: OccasionListRow; actor: Actor }) {
  const base = `/admin/ocasiones/${occasion.id}`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <PrintButton />
      <Link
        href={`/presentar/ocasion/${occasion.id}`}
        target="_blank"
        data-no-imprimir
        className="boton-secundario min-h-11 px-4 py-2 text-sm"
      >
        {t("T-5005")}
      </Link>
      {occasion.status === "DRAFT" ? (
        canOpenOccasion(actor, occasion) ? (
          <LifecycleButton occasionId={occasion.id} op="open" />
        ) : (
          <p className="text-sm text-tinta-suave">{t("T-653")}</p>
        )
      ) : null}
      {occasion.status === "OPEN" ? <LifecycleButton occasionId={occasion.id} op="close" /> : null}
      {occasion.status !== "CANCELLED" ? <RotatingCodeButtons occasion={occasion} /> : null}
      {canRegisterByHand(actor, occasion) ? (
        <Link href={`${base}/anfitrion`} className="boton-secundario">
          {t("T-607")}
        </Link>
      ) : null}
      {actor.isAdmin && occasion.status !== "CANCELLED" ? (
        <Link href={`${base}?accion=cancelar`} className="boton-secundario text-oe-orange">
          {tList("T-589")[2]}
        </Link>
      ) : null}
    </div>
  );
}
