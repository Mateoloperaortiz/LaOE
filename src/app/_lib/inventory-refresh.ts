import "server-only";
import { revalidatePath } from "next/cache";

/** Las pantallas que cambian al reservar o cancelar. */
export function refreshReservations() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/admin/calendario");
  revalidatePath("/admin/mesa");
}

/** Las que cambian al entregar, recibir o registrar una novedad. */
export function refreshDeliveries() {
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/admin/campo");
  revalidatePath("/app", "layout");
}
