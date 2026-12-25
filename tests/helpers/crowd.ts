import { seedMember } from "../factories";
import { warmPool } from "./pool";

// El pool tiene 10 conexiones por proceso (`src/db/client.ts`). Un comando que pide otra mientras tiene
// la suya deja a todos esperando apenas coinciden diez, y nadie avanza hasta que vence la espera.

const POOL_SIZE = 10;
const CROWD_SIZE = 4 * POOL_SIZE;

/** Miembros activos, más que conexiones tiene el pool; el correo de cada uno sale de `name`. */
export async function seedCrowd(name: string): Promise<{ id: string; email: string }[]> {
  const people: { id: string; email: string }[] = [];
  for (let index = 0; index < CROWD_SIZE; index += 1) {
    const email = `${name}.${index}@eafit.edu.co`;
    people.push({ id: await seedMember(email), email });
  }
  return people;
}

/** Todos en el mismo instante, con el pool ya abierto. Si alguno falla, lanza su error. */
export async function allAtOnce<Item, Result>(
  items: readonly Item[],
  act: (item: Item, index: number) => Promise<Result>,
): Promise<Result[]> {
  await warmPool(POOL_SIZE);
  const settled = await Promise.allSettled(items.map(act));
  const failures = settled.filter((result) => result.status === "rejected");
  if (failures.length > 0) {
    throw new Error(`Fallaron ${failures.length} de ${items.length}`, {
      cause: failures[0]?.reason,
    });
  }
  return settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}
