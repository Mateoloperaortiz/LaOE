import { cache } from "react";
import { SESSION_COOKIE } from "./cookie";
import type { Actor } from "./domain/actor";
import { findSessionByToken, resolveActor, touchSession } from "./domain/session";

// El actor del request, resuelto una sola vez (ADR-011). Aquí sí se leen cookies; el dominio nunca.

export const getActor = cache(async (): Promise<Actor | null> => {
  // El API público también se usa en jobs Node. Next solo se carga al atender un request.
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }
  const actor = await resolveActor(token);
  if (actor) {
    const record = await findSessionByToken(token);
    if (record) {
      await touchSession(record);
    }
  }
  return actor;
});
