import "server-only";
import { revalidatePath } from "next/cache";
import { rejectionMessage } from "./action";

/**
 * Un aval que pide un formulario del navegador, que espera el error como valor y navega él mismo.
 * `page` es la pantalla desde la que se pide.
 */
export async function requestApproval(
  page: string,
  command: () => Promise<unknown>,
): Promise<{ error?: string }> {
  try {
    await command();
  } catch (error) {
    return { error: rejectionMessage(error) };
  }
  revalidatePath(page);
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}
