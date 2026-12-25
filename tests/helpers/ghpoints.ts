import { type GhManifest, ghManifestSchema } from "../../scripts/lib/ghpoints-plan";

/** Un lote sintético de GHPOINTS: una actividad con una participante. */
export const ghManifest = (overrides: Partial<GhManifest> = {}): GhManifest =>
  ghManifestSchema.parse({
    format: "oe-ghpoints/2",
    batchId: "synthetic-batch",
    termCode: "2025-2",
    targetTermId: "term-test",
    allowOnLeavePoints: true,
    sources: [{ key: "SOURCE", path: "source.txt", sha256: "0".repeat(64) }],
    activities: [
      {
        key: "ACTIVITY",
        title: "Actividad sintética",
        type: "DECORACION",
        date: "2025-09-08",
        endDate: "2025-09-10",
        datePrecision: "DAY",
        newMembersOnly: true,
        existingOccasionId: null,
        sourceKey: "SOURCE",
        evidenceEvaluation: "GOOD",
        participants: [{ recordId: "RECORD", email: "person@example.test", sourceRow: 1 }],
      },
    ],
    ...overrides,
  });

/** El primero de una lista que no puede venir vacía. */
export function first<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("Falta dato sintético");
  return item;
}
