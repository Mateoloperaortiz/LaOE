import { describe, expect, it } from "vitest";
import { readReviewReply, reviewPacket } from "@/app/admin/avales/gh/packet";
import { ghRubricInput } from "@/modules/people/domain/gh-review";
import { t } from "@/shared/copy";

const rubric = {
  kind: "SANCTION" as const,
  revision: 0,
  criteria: ["La referencia permite ubicar el antecedente", "Gestión Humana recibió el soporte"],
};
const code = "a4b58f2c300d";

describe("La rúbrica es de GH y la consulta solo lleva evidencia desidentificada", () => {
  it("admite criterios generales y normaliza el espacio", () => {
    expect(
      ghRubricInput.parse({
        ...rubric,
        criteria: ["  La   referencia está disponible.  ", rubric.criteria[1]],
      }).criteria,
    ).toEqual(["La referencia está disponible.", rubric.criteria[1]]);
  });
  it.each([
    { criteria: [] },
    { criteria: [" "] },
    { criteria: ["A".repeat(201)] },
    { criteria: ["Una regla", "una   regla"] },
    { criteria: Array.from({ length: 13 }, (_, i) => `Criterio ${i}`) },
    { criteria: ["Consultar a persona@ensayo.example"] },
    { criteria: ["Comunicar a María Ejemplo"] },
    { criteria: ["Llamar al 300 000 00 00"] },
    { criteria: ["Consultar prueba.example"] },
    { criteria: ["Acta del 15-10-2027"] },
    { criteria: ["Acta\nEvidencia"] },
    { kind: "EVENT" },
    { revision: -1 },
  ])("rechaza la rúbrica inválida %#", (bad) => {
    expect(ghRubricInput.safeParse({ ...rubric, ...bad }).success).toBe(false);
  });
  it("copia el sentido de los criterios y los respaldos sin copiar valores del aval", () => {
    const form = new FormData();
    form.set("C1", t("T-5774"));
    form.set("C2", t("T-5776"));
    form.set("note", "texto reservado");
    const record = {
      kind: "SANCTION" as const,
      cause: true,
      reference: false,
      occurredOn: true,
      committee: true,
      personName: "Miembro de prueba",
      committeeName: "Teatro",
      id: "interno",
      note: "datos reservados",
    };
    const raw = reviewPacket(record, rubric.criteria, form, code);
    const packet = JSON.parse(raw.slice(raw.indexOf("{")));
    expect(packet).toEqual({
      codigo: code,
      tipo: "falta",
      camposPresentes: { comite: true, causa: true, referencia: false, fecha: true },
      rubrica: [
        { codigo: "C1", criterio: rubric.criteria[0], respaldo: t("T-5774") },
        { codigo: "C2", criterio: rubric.criteria[1], respaldo: t("T-5776") },
      ],
    });
    expect(raw).not.toMatch(/interno|Miembro de prueba|Teatro|reservado/);
    form.set("C2", "Nombre privado");
    expect(() => reviewPacket(record, rubric.criteria, form, code)).toThrow();
  });
  it("en postulación no comparte nombres de cargo o comité ni el semestre", () => {
    const form = new FormData();
    form.set("C1", t("T-5773"));
    const fields = {
      kind: "CANDIDACY" as const,
      role: true,
      committee: true,
      term: true,
      roleLabel: "Cargo único",
      committeeName: "Teatro",
      termCode: "2031-2",
    };
    const raw = reviewPacket(fields, ["El cargo consta"], form, code);
    expect(raw).not.toMatch(/Teatro|Cargo único|2031-2|causa|referencia/);
    expect(JSON.parse(raw.slice(raw.indexOf("{"))).camposPresentes).toEqual({
      cargo: true,
      semestre: true,
      comite: true,
    });
  });
});

describe("Lectura de una respuesta manual de IA", () => {
  const reply = {
    codigo: code,
    resumen: "La evidencia está incompleta",
    recomendacion: "ACLARAR",
    fundamento: "Revisar el soporte de C1",
  };
  it("acepta el JSON de esta consulta, incluso con cercas Markdown", () => {
    expect(readReviewReply(`\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``, code)).toEqual({
      resumen: reply.resumen,
      recomendacion: reply.recomendacion,
      fundamento: reply.fundamento,
    });
  });
  it("descarta otra consulta, instrucciones adicionales, valores ajenos y exceso de texto", () => {
    for (const raw of [
      "sin JSON",
      "null",
      JSON.stringify({ ...reply, codigo: "otra" }),
      JSON.stringify({ ...reply, decision: "APPROVED" }),
      JSON.stringify({ ...reply, recomendacion: "APPROVED" }),
      JSON.stringify({ ...reply, resumen: " " }),
      JSON.stringify({ ...reply, fundamento: "a".repeat(1201) }),
    ]) {
      expect(readReviewReply(raw, code)).toBeNull();
    }
  });
});
