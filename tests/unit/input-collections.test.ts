import { describe, expect, it, vi } from "vitest";
import { transferPayloadSchema } from "@/modules/crm/domain/requests-pure";
import { editionInputSchema } from "@/modules/events/domain/editions";
import { boostCampaignInputSchema } from "@/modules/participation/domain/boost-campaigns";
import { admitInputSchema } from "@/modules/people/domain/admission";
import { committeeRoleInputSchema } from "@/modules/people/domain/roles";
import { segmentInputSchema } from "@/modules/people/domain/segments";
import { decisionInputSchema } from "@/modules/permanence/domain/closing";

vi.mock("@/env", () => ({
  getEnv: () => ({ APP_TIMEZONE: "America/Bogota" }),
}));

// Solo tiene la longitud: si Zod llega a validar un elemento, el acceso falla de inmediato (ADR-146).
function unreadCollection(): unknown[] {
  const values: unknown[] = [];
  Object.defineProperty(values, 0, {
    get() {
      throw new Error("La colección sobredimensionada recorrió un elemento");
    },
  });
  values.length = 1_001;
  return values;
}

describe("colecciones recibidas del usuario", () => {
  it.each([
    "leaveCommitteeIds",
    "joinCommitteeIds",
  ] as const)("rechaza %s de una transferencia antes de recorrer sus elementos", (field) => {
    const parsed = transferPayloadSchema.safeParse({
      reason: "Cambio para el siguiente semestre",
      [field]: unreadCollection(),
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues).toMatchObject([{ code: "too_big", path: [field] }]);
    }
  });

  it.each([
    {
      name: "alta de persona",
      schema: admitInputSchema,
      input: { termId: "term-test" },
      field: "committeeIds",
    },
    {
      name: "organizadores de la edición",
      schema: editionInputSchema,
      input: {
        eventId: "event-test",
        slug: "edicion-test",
        name: "Edición de prueba",
        startsAt: "2026-10-25T10:00",
      },
      field: "committeeIds",
    },
    ...["challengeIds", "occasionIds"].map((field) => ({
      name: `campaña de puntos: ${field}`,
      schema: boostCampaignInputSchema,
      input: {
        name: "Campaña de prueba",
        percent: 25,
        startsAt: "2026-10-25T10:00:00Z",
        endsAt: "2026-10-26T10:00:00Z",
      },
      field,
    })),
    {
      name: "decisiones por comité del cierre de permanencia",
      schema: decisionInputSchema,
      input: { personId: "person-test", person: "CONTINUES" },
      field: "committees",
    },
    {
      name: "capacidades del cargo",
      schema: committeeRoleInputSchema,
      input: { code: "GENERAL", label: "General" },
      field: "capabilities",
    },
    ...["stages", "statuses", "committeeIds", "roleCodes", "tagIds"].map((field) => ({
      name: `segmento: ${field}`,
      schema: segmentInputSchema,
      input: { name: "Segmento de prueba" },
      field,
    })),
  ])("rechaza $name antes de recorrer sus elementos", ({ schema, input, field }) => {
    const parsed = schema.safeParse({ ...input, [field]: unreadCollection() });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues).toMatchObject([{ code: "too_big", path: [field] }]);
    }
  });

  it("conserva selecciones normales, valores por defecto y la normalización de capacidades", () => {
    expect(
      transferPayloadSchema.parse({ reason: "Cambio de comité", joinCommitteeIds: ["comite"] }),
    ).toMatchObject({ leaveCommitteeIds: [], joinCommitteeIds: ["comite"] });
    expect(admitInputSchema.parse({ termId: "term", committeeIds: ["a", "a", "b"] })).toMatchObject(
      { committeeIds: ["a", "a", "b"] },
    );
    expect(
      committeeRoleInputSchema.parse({
        code: "GENERAL",
        label: "General",
        capabilities: ["ROSTER", "ROSTER", "FINANCE"],
      }).capabilities,
    ).toEqual(["ROSTER", "FINANCE"]);
    expect(segmentInputSchema.parse({ name: "Segmento de prueba" })).toMatchObject({
      stages: [],
      statuses: [],
      committeeIds: [],
      roleCodes: [],
      tagIds: [],
    });
  });
});
