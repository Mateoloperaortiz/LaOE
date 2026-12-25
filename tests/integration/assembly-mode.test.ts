import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  createPollAs,
  listPendingVotes,
  listPolls,
  listPollsForMember,
  setPollStatusAs,
  votePollAs,
} from "@/modules/participation";
import { assemblyVoter } from "@/modules/participation/schema";
import { t } from "@/shared/copy";
import { seedCheckIn, seedMember, seedOccasion, seedTerm } from "../factories";
import { actor } from "../factories/actor";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

// El modo asamblea (ADR-180): vota quien está presente, una vez; una sola consulta abierta por
// asamblea; y en una secreta el padrón no guarda la opción y los resultados salen al cerrar.

beforeEach(truncateAll);
afterAll(() => closeDb());

async function assemblyWith(present: string[]) {
  const termId = await seedTerm();
  const { id } = await seedOccasion(termId, {
    title: "Asamblea ordinaria",
    kind: "ASSEMBLY",
    assemblyKind: "ORDINARY",
    points: 0,
  });
  for (const personId of present) await seedCheckIn(id, personId, "APPROVED");
  return id;
}

describe("modo asamblea", () => {
  it("quien está presente vota una vez; quien no, no; y los resultados se ven en una consultiva", async () => {
    const ana = await seedMember("ana.asamblea@eafit.edu.co");
    const beto = await seedMember("beto.asamblea@eafit.edu.co");
    const absent = await seedMember("ausente.asamblea@eafit.edu.co");
    const occasionId = await assemblyWith([ana, beto]);
    const { id: pollId } = await createPollAs(actor(ana), {
      occasionId,
      question: "¿Cambiamos la hora de la reunión?",
      options: ["Sí", "No"],
      secret: false,
    });

    await expect(votePollAs(actor(ana), pollId, 0)).rejects.toThrow(t("T-4997"));
    // Un borrador solo lo ve quien opera la asamblea: la lectura general y la del miembro lo excluyen.
    expect(await listPolls(occasionId)).toEqual([]);
    expect((await listPollsForMember(ana, occasionId)).polls).toEqual([]);
    expect((await listPolls(occasionId, { includeDrafts: true })).map((p) => p.id)).toEqual([
      pollId,
    ]);
    await setPollStatusAs(actor(ana), pollId, "OPEN");
    expect(await listPendingVotes(beto)).toEqual([
      { occasionId, occasionTitle: "Asamblea ordinaria" },
    ]);
    await votePollAs(actor(ana), pollId, 0);
    await votePollAs(actor(beto), pollId, 1);
    await expect(votePollAs(actor(ana), pollId, 1)).rejects.toThrow(t("T-4996"));
    await expect(votePollAs(actor(absent), pollId, 0)).rejects.toThrow(t("T-4995"));

    const [poll] = await listPolls(occasionId);
    expect(poll?.voters).toBe(2);
    expect(poll?.results?.map((item) => item.votes)).toEqual([1, 1]);
    expect(await listPendingVotes(beto)).toEqual([]);
    expect((await listPollsForMember(ana, occasionId)).polls[0]?.voted).toBe(true);
  });

  it("una secreta no guarda la opción de nadie y sus resultados salen al cerrar", async () => {
    const ana = await seedMember("ana.secreta@eafit.edu.co");
    const beto = await seedMember("beto.secreta@eafit.edu.co");
    const occasionId = await assemblyWith([ana, beto]);
    const { id: pollId } = await createPollAs(actor(ana), {
      occasionId,
      question: "Elección de la junta",
      options: ["Plancha 1", "Plancha 2", "En blanco"],
      secret: true,
    });
    await setPollStatusAs(actor(ana), pollId, "OPEN");
    await votePollAs(actor(ana), pollId, 1);
    await votePollAs(actor(beto), pollId, 1);

    const voters = await getDb()
      .select({ optionIndex: assemblyVoter.optionIndex })
      .from(assemblyVoter)
      .where(eq(assemblyVoter.pollId, pollId));
    expect(voters).toEqual([{ optionIndex: null }, { optionIndex: null }]);
    expect((await listPolls(occasionId))[0]).toMatchObject({ voters: 2, results: null });

    await setPollStatusAs(actor(ana), pollId, "CLOSED");
    expect((await listPolls(occasionId))[0]?.results?.map((item) => item.votes)).toEqual([0, 2, 0]);
  });

  it("en la asamblea votan todos a la vez, más gente que conexiones: entran todos y la cuenta cuadra", async () => {
    // El pool tiene 10 conexiones (`src/db/client.ts`). Si el voto que bloqueó la consulta pide otra, las
    // nueve restantes las tienen los que esperan ese candado, y nadie avanza.
    const present: string[] = [];
    for (let index = 0; index < 40; index += 1) {
      present.push(await seedMember(`voto${index}.asamblea@eafit.edu.co`));
    }
    const occasionId = await assemblyWith(present);
    const { id: pollId } = await createPollAs(SYSTEM_ACTOR, {
      occasionId,
      question: "¿Aprobamos el acta anterior?",
      options: ["Sí", "No"],
      secret: false,
    });
    await setPollStatusAs(SYSTEM_ACTOR, pollId, "OPEN");

    await warmPool(10);
    const votes = await Promise.allSettled(
      present.map((personId, index) =>
        votePollAs(actor(personId), pollId, index % 4 === 0 ? 1 : 0),
      ),
    );

    expect(votes.filter((vote) => vote.status === "rejected")).toEqual([]);
    const [poll] = await listPolls(occasionId);
    expect(poll?.results?.map((item) => item.votes)).toEqual([30, 10]);
    expect(await getDb().$count(assemblyVoter, eq(assemblyVoter.pollId, pollId))).toBe(40);
  });

  it("una sola consulta abierta por asamblea, y las opciones dentro del rango", async () => {
    const ana = await seedMember("ana.abierta@eafit.edu.co");
    const occasionId = await assemblyWith([ana]);
    const first = await createPollAs(actor(ana), {
      occasionId,
      question: "Primera pregunta",
      options: ["A", "B"],
      secret: false,
    });
    const second = await createPollAs(actor(ana), {
      occasionId,
      question: "Segunda pregunta",
      options: ["A", "B"],
      secret: false,
    });
    await setPollStatusAs(actor(ana), first.id, "OPEN");

    await expect(setPollStatusAs(actor(ana), second.id, "OPEN")).rejects.toThrow(t("T-4998"));
    await expect(
      createPollAs(actor(ana), {
        occasionId,
        question: "Sin opciones",
        options: ["Sola"],
        secret: false,
      }),
    ).rejects.toThrow(t("T-4994", { min: 2, max: 8 }));
  });
});
