import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import {
  closeTermPermanenceAs,
  confirmAllProposedAs,
  confirmDecisionsAs,
  recomputeSnapshots,
} from "@/modules/permanence";
import { tLabels, tList } from "@/shared/copy";
import { closingWorld } from "../helpers/closing-world";
import { copyPattern } from "../helpers/copy";
import { drainOutbox } from "../helpers/outbox";
import { elements } from "../helpers/react-tree";
import { truncateAll } from "./db";

// El motivo que la pestaña de permanencia de la Persona 360 le muestra a GH junto a cada decisión
// confirmada del cierre (T-831), cuando GH confirmó la propuesta sin escribir motivo. El cierre
// propone con su motivo automático, uno de los seis de T-801, y `confirmDecisions` lo guarda con la
// decisión: la pestaña muestra ese, cambien o no los hechos después de confirmar. Va por el camino
// de verdad: el cierre propone, GH confirma con los comandos del módulo y la pantalla se monta
// entera contra Postgres; solo se reemplaza quién tiene la sesión.
// El motivo lo resuelve el dominio, con la misma regla con la que el cierre propone (ADR-128).

const session = vi.hoisted(() => ({ personId: "" }));

vi.mock("next/font/local", () => import("../helpers/next"));
vi.mock("next/headers", () => import("../helpers/next"));
vi.mock("next/cache", () => import("../helpers/next"));
vi.mock("next/navigation", () => import("../helpers/next"));
vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  requireAdminActor: async () => ({ personId: session.personId, ip: null }),
}));

const { default: PersonaPage } = await import("@/app/admin/personas/[id]/page");
const { TabPermanencia } = await import("@/app/admin/personas/[id]/_ui/TabPermanencia");

const DECISIONS = ["CONTINUES", "PROBATION", "EXIT_COMMITTEE", "EXIT_OE"] as const;
type Decision = (typeof DECISIONS)[number];

const decisionLabels = tLabels("T-802", DECISIONS);
/** Los seis motivos automáticos del cierre, con el nombre de lo que dice cada uno. */
const [met, inBand, belowBand, noCommitteeLeft, lostAssembly, sanctions] = tList("T-801");
const [, , decisionsTitle] = tList("T-829");

function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(text).join("");
  }
  return isValidElement<{ children?: ReactNode }>(node) ? text(node.props.children) : "";
}

/** Las líneas del bloque «Decisiones» de la pestaña, como las lee GH: primero el comité, al final la persona. */
async function decisionsShown(personId: string, termId: string): Promise<string[]> {
  const page = await PersonaPage({
    params: Promise.resolve({ id: personId }),
    searchParams: Promise.resolve({ pestana: "permanencia", semestre: termId }),
  });
  const tab = elements(page).find((element) => element.type === TabPermanencia);
  if (!tab) {
    throw new Error("la pantalla no montó la pestaña de permanencia");
  }
  const drawn = await TabPermanencia(tab.props as Parameters<typeof TabPermanencia>[0]);
  const block = elements(drawn).find((element) => element.props.titulo === decisionsTitle);
  return block
    ? elements(block)
        .filter((element) => element.type === "li")
        .map(text)
    : [];
}

/** Una línea de «Decisiones»: de quién es, qué se decidió y con qué motivo; quién y cuándo, lo que sea. */
function line(committee: string | null, decision: Decision, reason: string | undefined) {
  if (!reason) {
    throw new Error("a T-801 o al motivo escrito le falta el texto de esta línea");
  }
  const shown = copyPattern("T-831", { decisión: decisionLabels[decision], motivo: reason });
  return expect.stringMatching(
    new RegExp(`^${committee ? `${committee} · ` : ""}${shown.source}$`),
  );
}

/** El mundo del cierre, con quien decide por GH en la sesión. */
async function setup() {
  const world = await closingWorld();
  session.personId = world.actor.personId;
  return world;
}

describe("el motivo de una decisión del cierre en la pestaña de permanencia de la Persona 360", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("sin motivo escrito, cada decisión de comité muestra el motivo de su propuesta: cumplió, quedó en la banda de prueba o fuera de ella", async () => {
    const { termId, actor, member, closePoints } = await setup();
    const meets = await member("cumple.motivos@eafit.edu.co", { level: "MEETS" });
    const onProbation = await member("prueba.motivos@eafit.edu.co", { level: "BAND" });
    const below = await member("no-alcanza.motivos@eafit.edu.co", { level: "BELOW" });
    await closePoints();
    await confirmAllProposedAs(actor, termId);

    expect(await decisionsShown(meets, termId)).toEqual([
      line("A3", "CONTINUES", met),
      line(null, "CONTINUES", met),
    ]);
    expect(await decisionsShown(onProbation, termId)).toEqual([
      line("A3", "PROBATION", inBand),
      line(null, "CONTINUES", met),
    ]);
    // A quien no le queda un comité donde cumpla o esté en prueba, el cierre le propone salir de la OE.
    expect(await decisionsShown(below, termId)).toEqual([
      line("A3", "EXIT_COMMITTEE", belowBand),
      line(null, "EXIT_OE", noCommitteeLeft),
    ]);
  });

  it("a quien sale por faltar a una asamblea obligatoria celebrada le muestra ese motivo", async () => {
    const { termId, actor, member, closePoints, closingRow } = await setup();
    const absent = await member("falto.motivos@eafit.edu.co", { level: "MEETS", attends: false });
    await closePoints();
    expect(await closingRow(absent)).toMatchObject({
      personProposed: "EXIT_OE",
      personReason: 4,
      mandatoryMet: false,
    });
    await confirmAllProposedAs(actor, termId);

    expect(await decisionsShown(absent, termId)).toEqual([
      line("A3", "CONTINUES", met),
      line(null, "EXIT_OE", lostAssembly),
    ]);
  });

  it("a quien sale por una falta grave más otra sanción le muestra ese motivo, antes y después de aplicar el cierre", async () => {
    const { termId, actor, member, closePoints, closingRow } = await setup();
    const warned = await member("sancionado.motivos@eafit.edu.co", {
      level: "MEETS",
      sanctioned: true,
    });
    await closePoints();
    // El cierre lo propone por las sanciones: cumple en su comité y no faltó a ninguna obligatoria.
    expect(await closingRow(warned)).toMatchObject({
      personProposed: "EXIT_OE",
      personReason: 5,
      mandatoryMet: true,
    });
    await confirmAllProposedAs(actor, termId);

    const shown = [line("A3", "CONTINUES", met), line(null, "EXIT_OE", sanctions)];
    expect(await decisionsShown(warned, termId)).toEqual(shown);
    // Cerrado el término, la pestaña lee el resultado congelado.
    await closeTermPermanenceAs(actor, termId);
    expect(await decisionsShown(warned, termId)).toEqual(shown);
    // Y aplicado el cierre, que es trabajo del outbox y le da la baja, lo sigue mostrando.
    await drainOutbox();
    expect(await decisionsShown(warned, termId)).toEqual(shown);
  });

  it("a un nuevo que sale por sanciones le muestra ese motivo aunque tenga la inducción pendiente", async () => {
    const { termId, actor, member, closePoints, closingRow } = await setup();
    const warned = await member("nuevo-sancionado.motivos@eafit.edu.co", {
      level: "BAND",
      isNew: true,
      sanctioned: true,
    });
    await closePoints();
    // Fue a la única asamblea que se celebró: lo que no tiene cumplido es la inducción, que nadie registró.
    expect(await closingRow(warned)).toMatchObject({
      isNew: true,
      personProposed: "EXIT_OE",
      personReason: 5,
      mandatoryMet: false,
    });
    await confirmAllProposedAs(actor, termId);

    expect(await decisionsShown(warned, termId)).toEqual([
      line("A3", "EXIT_COMMITTEE", belowBand),
      line(null, "EXIT_OE", sanctions),
    ]);
  });

  it("a un nuevo que se queda sin comité le muestra ese motivo: la inducción pendiente no es una asamblea perdida", async () => {
    const { termId, actor, member, closePoints, closingRow } = await setup();
    const below = await member("nuevo-sin-comite.motivos@eafit.edu.co", {
      level: "BELOW",
      isNew: true,
    });
    await closePoints();
    // El cierre lo propone porque no le queda comité; la obligatoria no cumplida no es una perdida.
    expect(await closingRow(below)).toMatchObject({
      isNew: true,
      personProposed: "EXIT_OE",
      personReason: 3,
      mandatoryMet: false,
    });
    await confirmAllProposedAs(actor, termId);

    expect(await decisionsShown(below, termId)).toEqual([
      line("A3", "EXIT_COMMITTEE", belowBand),
      line(null, "EXIT_OE", noCommitteeLeft),
    ]);
  });

  it("una decisión con motivo escrito muestra ese motivo en todas sus líneas, no el automático", async () => {
    const { termId, a3, actor, member, closePoints } = await setup();
    const below = await member("con-motivo.motivos@eafit.edu.co", { level: "BELOW" });
    await closePoints();
    const written = "Se queda en prueba: entregó su plan de mejora";
    await confirmDecisionsAs(actor, termId, {
      personId: below,
      person: "CONTINUES",
      committees: [{ committeeId: a3, decision: "PROBATION" }],
      reason: written,
    });

    expect(await decisionsShown(below, termId)).toEqual([
      line("A3", "PROBATION", written),
      line(null, "CONTINUES", written),
    ]);
  });

  it("si los hechos cambian después de confirmar, cada línea sigue mostrando el motivo de lo que se propuso y no el de lo que hoy se propondría", async () => {
    const { termId, actor, member, setLevel, closePoints, closingRow } = await setup();
    const below = await member("credito-tardio.motivos@eafit.edu.co", { level: "BELOW" });
    await closePoints();
    await confirmAllProposedAs(actor, termId);
    // GH le reconoce después el crédito que le faltaba: hoy el cierre le propondría continuar.
    await setLevel(below, "MEETS");
    await recomputeSnapshots(termId);
    expect(await closingRow(below)).toMatchObject({
      personProposed: "CONTINUES",
      personReason: 0,
      drifted: true,
    });

    expect(await decisionsShown(below, termId)).toEqual([
      line("A3", "EXIT_COMMITTEE", belowBand),
      line(null, "EXIT_OE", noCommitteeLeft),
    ]);
  });

  it("si le ajustan el requisito después de confirmar su salida por una asamblea perdida, la línea sigue mostrando ese motivo, que se guardó con la decisión: a un nuevo con la inducción pendiente y a un veterano (DT-392)", async () => {
    const { termId, actor, member, adjustRequirement, closePoints, closingRow } = await setup();
    const absent = await member("nuevo-falto.motivos@eafit.edu.co", {
      level: "MEETS",
      attends: false,
      isNew: true,
    });
    const veteran = await member("veterano-falto.motivos@eafit.edu.co", {
      level: "MEETS",
      attends: false,
    });
    await closePoints();
    // Faltaron a la única ordinaria celebrada: el cierre los propone por esa asamblea, y les queda comité.
    expect(await closingRow(absent)).toMatchObject({
      isNew: true,
      personProposed: "EXIT_OE",
      personReason: 4,
      mandatoryMet: false,
    });
    expect(await closingRow(veteran)).toMatchObject({
      isNew: false,
      personProposed: "EXIT_OE",
      personReason: 4,
      mandatoryMet: false,
    });
    await confirmAllProposedAs(actor, termId);
    for (const personId of [absent, veteran]) {
      expect(await decisionsShown(personId, termId)).toEqual([
        line("A3", "CONTINUES", met),
        line(null, "EXIT_OE", lostAssembly),
      ]);
    }

    // GH les ajusta el requisito: ya no se les exige ninguna ordinaria, y esa asamblea deja de estar perdida.
    for (const personId of [absent, veteran]) {
      await adjustRequirement(personId);
    }
    await recomputeSnapshots(termId);
    // Hoy el cierre les propondría continuar. Al nuevo lo obligatorio le sigue sin cumplir por la
    // inducción pendiente; al veterano no.
    expect(await closingRow(absent)).toMatchObject({
      personProposed: "CONTINUES",
      personReason: 0,
      mandatoryMet: false,
      drifted: true,
    });
    expect(await closingRow(veteran)).toMatchObject({
      personProposed: "CONTINUES",
      personReason: 0,
      mandatoryMet: true,
      drifted: true,
    });

    // La línea dice el motivo que `confirmDecisions` guardó con la decisión. El veterano prueba que se
    // lee el guardado: recalculado hoy le daría «no le queda un comité», y comité le queda.
    for (const personId of [absent, veteran]) {
      expect(await decisionsShown(personId, termId)).toEqual([
        line("A3", "CONTINUES", met),
        line(null, "EXIT_OE", lostAssembly),
      ]);
      // Y es el que quedó guardado con la decisión de la persona, que sigue siendo la confirmada.
      expect((await closingRow(personId))?.personDecision).toMatchObject({
        proposed: "EXIT_OE",
        proposalReason: 4,
      });
    }
  });

  it("si le revocan la falta grave después de confirmar su salida por sanciones, la línea sigue mostrando ese motivo (DT-392)", async () => {
    const { termId, actor, member, revokeMajor, closePoints, closingRow } = await setup();
    const warned = await member("revocada.motivos@eafit.edu.co", {
      level: "MEETS",
      sanctioned: true,
    });
    await closePoints();
    expect(await closingRow(warned)).toMatchObject({
      personProposed: "EXIT_OE",
      personReason: 5,
      mandatoryMet: true,
    });
    await confirmAllProposedAs(actor, termId);

    await revokeMajor(warned);
    await recomputeSnapshots(termId);
    // Sin la falta grave no hay advertencia de expulsión: hoy el cierre le propondría continuar.
    expect(await closingRow(warned)).toMatchObject({
      personProposed: "CONTINUES",
      personReason: 0,
      mandatoryMet: true,
      drifted: true,
    });

    expect(await decisionsShown(warned, termId)).toEqual([
      line("A3", "CONTINUES", met),
      line(null, "EXIT_OE", sanctions),
    ]);
  });
});
