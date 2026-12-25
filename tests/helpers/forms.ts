import { getPublicForm } from "@/modules/forms";
import { seedForm } from "../factories";

export async function openForm(...input: Parameters<typeof seedForm>) {
  const id = await seedForm(...input);
  const view = await getPublicForm(input[0]);
  if (!view) throw new Error("form");
  return { id, view };
}
