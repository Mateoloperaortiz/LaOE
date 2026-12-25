import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { event } from "../schema";
import { MACROEVENT_SLUGS } from "./macroevents-pure";

export async function listMacroevents() {
  const rows = await getDb()
    .select({ id: event.id, slug: event.slug, name: event.name, summary: event.summary })
    .from(event)
    .where(inArray(event.slug, [...MACROEVENT_SLUGS]));
  const order: readonly string[] = MACROEVENT_SLUGS;
  return rows.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
}

export async function getMacroevent(slug: string) {
  return (await listMacroevents()).find((row) => row.slug === slug) ?? null;
}

export async function getEventRef(id: string, exec: Executor = getDb()) {
  const [row] = await exec
    .select({ id: event.id, slug: event.slug, name: event.name })
    .from(event)
    .where(eq(event.id, id));
  return row ?? null;
}
