import { describe, expect, it } from "vitest";
import { referenceGeneralRules } from "@/modules/permanence/domain/templates";
import {
  type GhActivity,
  type GhSnapshot,
  ghManifestSchema,
  legacyKey,
  planGhImport,
} from "../../scripts/lib/ghpoints-plan";
import { first } from "../helpers/first";
import { ghManifest } from "../helpers/ghpoints";

const ghSnapshot = (): GhSnapshot => ({
  queriedAt: "2025-09-14T18:00:00Z",
  environment: "test",
  terms: [
    {
      id: "term-test",
      code: "2025-2",
      starts_on: "2025-07-01",
      ends_on: "2025-12-31",
      points_closed_at: null,
      permanence_closed_at: null,
    },
  ],
  people: [
    {
      id: "person-test",
      email: "person@example.test",
      full_name: "Persona sintética",
      stage: "MEMBER",
      anonymized_at: null,
      status: "ACTIVE",
      first_term_id: "term-test",
    },
  ],
  occasions: [],
  checkIns: [],
  entries: [],
  groups: [],
  groupMemberships: [],
  rules: [],
  generalTableLocked: false,
});

/** El mismo JSON con las claves de cada objeto en el orden contrario. */
const keysReversed = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value), (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).reverse())
      : item,
  );

/** Lo que vuelve asamblea a una actividad del lote. */
const assemblyFields = (
  { date }: GhActivity,
  assemblyKind: GhActivity["assemblyKind"] = "ORDINARY",
) => ({ type: "ASAMBLEA" as const, assemblyKind, newMembersOnly: false, endDate: date });

type GhOccasion = GhSnapshot["occasions"][number];
/** Una asamblea cerrada que la base ya tiene. */
const assemblyOccasion = (
  fields: Pick<GhOccasion, "id" | "title" | "starts_at"> & Partial<GhOccasion>,
): GhOccasion => ({
  legacy_id: null,
  kind: "ASSEMBLY",
  assembly_kind: "ORDINARY",
  category: "OTHER",
  new_members_only: false,
  status: "CLOSED",
  points: 0,
  ends_at: null,
  ...fields,
});
const row = (snapshot: GhSnapshot, manifest = ghManifest()) =>
  planGhImport(manifest, snapshot).activities[0]?.rows[0];

describe("preparación de GH Points", () => {
  it("admite la asistencia parcial de una asamblea con su lista y la fila de origen", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const parsed = ghManifestSchema.parse({
      ...manifest,
      activities: [
        {
          ...activity,
          ...assemblyFields(activity),
          participants: [
            {
              ...first(activity.participants),
              attendanceExtent: "PARTIAL",
              attendanceEvidence: [
                { list: "FIRST", sourceKey: "SOURCE", sourceSheet: "Primera", sourceRow: 7 },
              ],
            },
          ],
        },
      ],
    });
    expect(first(first(parsed.activities).participants)).toMatchObject({
      attendanceExtent: "PARTIAL",
      attendanceEvidence: [
        { list: "FIRST", sourceKey: "SOURCE", sourceSheet: "Primera", sourceRow: 7 },
      ],
    });
  });
  it("retiene una clasificación que no coincide con las listas o sus fuentes", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const participant = first(activity.participants);
    const firstEvidence = { list: "FIRST", sourceKey: "SOURCE", sourceRow: 7 };
    const secondEvidence = { list: "SECOND", sourceKey: "SOURCE", sourceRow: 9 };
    const assembly = { ...activity, ...assemblyFields(activity) };
    const accepts = (base: object, attendee: object) =>
      ghManifestSchema.safeParse({
        ...manifest,
        activities: [{ ...base, participants: [attendee] }],
      }).success;
    for (const invalid of [
      { ...participant, attendanceExtent: "PARTIAL" },
      { ...participant, attendanceExtent: "FULL", attendanceEvidence: [firstEvidence] },
      {
        ...participant,
        attendanceExtent: "PARTIAL",
        attendanceEvidence: [firstEvidence, secondEvidence],
      },
      {
        ...participant,
        attendanceExtent: "FULL",
        attendanceEvidence: [firstEvidence, firstEvidence],
      },
      {
        ...participant,
        attendanceExtent: "PARTIAL",
        attendanceEvidence: [{ ...firstEvidence, sourceKey: "UNKNOWN" }],
      },
    ])
      expect(accepts(assembly, invalid)).toBe(false);
    expect(
      accepts(activity, {
        ...participant,
        attendanceExtent: "PARTIAL",
        attendanceEvidence: [firstEvidence],
      }),
    ).toBe(false);
    expect(
      accepts(activity, { ...participant, attendanceEvidence: [firstEvidence, secondEvidence] }),
    ).toBe(false);
    expect(
      accepts(assembly, {
        ...participant,
        attendanceExtent: "FULL",
        attendanceEvidence: [firstEvidence, secondEvidence],
      }),
    ).toBe(true);
  });
  it("la vista previa separa completas y parciales y conserva la lista acreditada", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const participant = first(activity.participants);
    Object.assign(activity, {
      ...assemblyFields(activity),
      participants: [
        {
          ...participant,
          attendanceExtent: "PARTIAL",
          attendanceEvidence: [{ list: "FIRST", sourceKey: "SOURCE", sourceRow: 7 }],
        },
        { recordId: "FULL-RECORD", email: "other@example.test", sourceRow: 8 },
      ],
    });
    const snapshot = ghSnapshot();
    snapshot.people.push({
      ...first(snapshot.people),
      id: "other-person",
      email: "other@example.test",
    });
    const plan = planGhImport(manifest, snapshot);
    expect(plan.summary).toMatchObject({
      rowsToAdd: 2,
      fullToAdd: 1,
      partialToAdd: 1,
      pointsToAdd: 0,
    });
    expect(first(first(plan.activities).rows)).toMatchObject({
      action: "ADD",
      attendanceExtent: "PARTIAL",
      attendanceList: "FIRST",
      points: 0,
    });
    expect(first(plan.activities).rows[1]).toMatchObject({
      action: "ADD",
      attendanceExtent: "FULL",
      attendanceList: null,
    });
  });
  it("reconoce una parcial ya excusada sin perder su lista ni cambiar la decisión", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    Object.assign(activity, assemblyFields(activity));
    Object.assign(first(activity.participants), {
      attendanceExtent: "PARTIAL",
      attendanceEvidence: [{ list: "FIRST", sourceKey: "SOURCE", sourceRow: 7 }],
    });
    const snapshot = ghSnapshot();
    snapshot.occasions = [
      assemblyOccasion({
        id: "assembly-test",
        legacy_id: legacyKey(manifest, activity),
        title: activity.title,
        starts_at: "2025-09-08T05:00:00Z",
        ends_at: "2025-09-09T05:00:00Z",
      }),
    ];
    snapshot.checkIns = [
      {
        id: "check-test",
        occasion_id: "assembly-test",
        person_id: "person-test",
        status: "EXCUSED",
      },
    ];
    Object.assign(first(snapshot.checkIns), {
      attendance_extent: "PARTIAL",
      attendance_list: "FIRST",
    });
    expect(row(snapshot, manifest)).toMatchObject({
      action: "EXISTS",
      attendanceExtent: "PARTIAL",
      points: 0,
    });
    Object.assign(first(snapshot.checkIns), { attendance_list: "SECOND" });
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_ATTENDANCE_CONFLICT");
    Object.assign(first(snapshot.checkIns), {
      attendance_extent: "FULL",
      attendance_list: null,
      status: "APPROVED",
    });
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_ATTENDANCE_CONFLICT");
    Object.assign(first(snapshot.checkIns), { attendance_extent: null, status: "EXCUSED" });
    Object.assign(first(activity.participants), {
      attendanceExtent: "FULL",
      attendanceEvidence: undefined,
    });
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_ATTENDANCE_CONFLICT");
  });
  it("exige clasificar las asambleas y no admite tipo de asamblea en actividades", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    for (const invalid of [
      { ...activity, type: "ASAMBLEA", newMembersOnly: false },
      { ...activity, assemblyKind: "ORDINARY" },
      { ...activity, type: "ASAMBLEA", assemblyKind: "ORDINARY" },
    ])
      expect(() => ghManifestSchema.parse({ ...manifest, activities: [invalid] })).toThrow();
    const assembly = { ...activity, ...assemblyFields(activity) };
    expect(() =>
      ghManifestSchema.parse({
        ...manifest,
        activities: [
          assembly,
          {
            ...assembly,
            key: "SECOND",
            participants: [
              { recordId: "SECOND-RECORD", email: "person@example.test", sourceRow: 2 },
            ],
          },
        ],
      }),
    ).toThrow("mismo día");
  });
  it("reconoce la asamblea aprobada sin crédito y retiene ledger o tipo incompatibles", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const snapshot = ghSnapshot();
    Object.assign(activity, assemblyFields(activity));
    snapshot.occasions = [
      assemblyOccasion({
        id: "assembly-test",
        legacy_id: legacyKey(manifest, activity),
        title: activity.title,
        starts_at: "2025-09-08T05:00:00Z",
        ends_at: "2025-09-09T05:00:00Z",
      }),
    ];
    snapshot.entries = [
      {
        id: "manual",
        person_id: "person-test",
        check_in_id: null,
        kind: "ADJUSTMENT",
        points: 50,
        reason: "Otro concepto",
        reversal_of_id: null,
      },
    ];
    expect(row(snapshot, manifest)).toMatchObject({
      action: "ADD",
      points: 0,
      evidenceAction: "NONE",
    });
    snapshot.checkIns = [
      {
        id: "check-test",
        occasion_id: "assembly-test",
        person_id: "person-test",
        status: "APPROVED",
      },
    ];
    expect(row(snapshot, manifest)).toMatchObject({ action: "EXISTS", points: 0 });
    first(snapshot.entries).check_in_id = "check-test";
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_CHECKIN_CONFLICT");
    snapshot.entries = [];
    first(snapshot.occasions).assembly_kind = "BOARD_ELECTION";
    expect(row(snapshot, manifest)?.reason).toBe("OCCASION_METADATA_CONFLICT");
  });
  it("retiene asambleas del mismo día sin conciliar y la permanencia cerrada", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const snapshot = ghSnapshot();
    Object.assign(activity, assemblyFields(activity));
    snapshot.occasions = [
      assemblyOccasion({
        id: "another",
        title: "Otro título",
        starts_at: "2025-09-08T20:00:00Z",
      }),
    ];
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_ASSEMBLY_NEEDS_MAPPING");
    snapshot.occasions = [];
    first(snapshot.terms).permanence_closed_at = "2025-12-31";
    expect(row(snapshot, manifest)?.reason).toBe("PERMANENCE_CLOSED");
  });
  it("admite varias vueltas adicionales en el lote aunque ya exista otra en el término", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    const snapshot = ghSnapshot();
    Object.assign(activity, assemblyFields(activity, "RUNOFF"));
    snapshot.occasions = [
      assemblyOccasion({
        id: "another",
        title: "Segunda vuelta",
        assembly_kind: "RUNOFF",
        starts_at: "2025-09-01T20:00:00Z",
      }),
    ];
    expect(row(snapshot, manifest)).toMatchObject({ action: "ADD", points: 0 });
    manifest.activities.push({
      ...activity,
      key: "SECOND",
      date: "2025-09-09",
      endDate: "2025-09-09",
      participants: [{ recordId: "SECOND-RECORD", email: "person@example.test", sourceRow: 2 }],
    });
    const parsed = ghManifestSchema.parse(manifest);
    const plan = planGhImport(parsed, snapshot);
    expect(plan.activities.map((planned) => planned.action)).toEqual(["CREATE", "CREATE"]);
    expect(plan.summary).toMatchObject({ activitiesToCreate: 2, rowsToAdd: 2, pointsToAdd: 0 });
  });
  it("concilia cada vuelta adicional por su referencia y reintenta sin mezclar sus asistencias", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    Object.assign(activity, assemblyFields(activity, "RUNOFF"));
    manifest.activities.push({
      ...activity,
      key: "NEXT-RUNOFF",
      date: "2025-09-09",
      endDate: "2025-09-09",
      participants: [{ recordId: "NEXT-RECORD", email: "person@example.test", sourceRow: 2 }],
    });
    const parsed = ghManifestSchema.parse(manifest);
    const snapshot = ghSnapshot();
    snapshot.occasions = parsed.activities.map((item, index) =>
      assemblyOccasion({
        id: `runoff-${index}`,
        legacy_id: legacyKey(parsed, item),
        title: item.title,
        assembly_kind: "RUNOFF",
        starts_at: `${item.date}T05:00:00Z`,
      }),
    );
    snapshot.checkIns = [
      {
        id: "first-check",
        occasion_id: "runoff-0",
        person_id: "person-test",
        status: "APPROVED",
      },
    ];
    const plan = planGhImport(parsed, snapshot);
    expect(plan.activities.map((planned) => planned.occasionId)).toEqual(["runoff-0", "runoff-1"]);
    expect(plan.activities.map((planned) => first(planned.rows).action)).toEqual(["EXISTS", "ADD"]);

    // La referencia explícita identifica la misma ocasión que la clave estable del lote.
    parsed.activities.forEach((item, index) => {
      item.existingOccasionId = `runoff-${index}`;
    });
    snapshot.checkIns.push({
      ...first(snapshot.checkIns),
      id: "next-check",
      occasion_id: "runoff-1",
    });
    expect(planGhImport(parsed, snapshot).summary).toMatchObject({
      activitiesToReuse: 2,
      rowsExisting: 2,
      rowsToAdd: 0,
      rowsBlocked: 0,
    });
    first(parsed.activities).existingOccasionId = "runoff-1";
    expect(first(planGhImport(parsed, snapshot).activities).reason).toBe("OCCASION_CONFLICT");
  });
  it("mantiene una sola elección de junta y exige conciliar la ya existente", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    Object.assign(activity, assemblyFields(activity, "BOARD_ELECTION"));
    const snapshot = ghSnapshot();
    snapshot.occasions = [
      assemblyOccasion({
        id: "existing-election",
        title: "Elección de junta",
        assembly_kind: "BOARD_ELECTION",
        starts_at: "2025-09-01T20:00:00Z",
      }),
    ];
    expect(row(snapshot, manifest)?.reason).toBe("EXISTING_ASSEMBLY_NEEDS_MAPPING");
    first(snapshot.occasions).status = "CANCELLED";
    expect(row(snapshot, manifest)).toMatchObject({ action: "ADD" });
    manifest.activities.push({
      ...activity,
      key: "SECOND-ELECTION",
      date: "2025-09-09",
      endDate: "2025-09-09",
      participants: [{ recordId: "SECOND-RECORD", email: "person@example.test", sourceRow: 2 }],
    });
    expect(() => ghManifestSchema.parse(manifest)).toThrow("elección de junta");
  });
  it("acepta licencia para los puntos solo con la política explícita y exige nuevos en decoración", () => {
    const snapshot = ghSnapshot();
    first(snapshot.people).status = "ON_LEAVE";
    expect(row(snapshot)).toMatchObject({ action: "ADD", points: 30, decoration: "ADD_GOOD" });
    expect(row(snapshot, { ...ghManifest(), allowOnLeavePoints: false })?.reason).toBe(
      "MEMBER_NOT_ELIGIBLE",
    );
    first(snapshot.people).first_term_id = "older";
    expect(row(snapshot)?.reason).toBe("NEW_MEMBERS_ONLY");
  });
  it("rechaza filas repetidas, fechas invertidas y decoración abierta a veteranos", () => {
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    for (const invalid of [
      { ...activity, newMembersOnly: false },
      { ...activity, endDate: "2025-09-07" },
      { ...activity, participants: [...activity.participants, ...activity.participants] },
    ])
      expect(() => ghManifestSchema.parse({ ...manifest, activities: [invalid] })).toThrow();
  });
  it("retiene desconocidos y rechaza otra base de destino", () => {
    expect(row({ ...ghSnapshot(), people: [] })?.reason).toBe("PERSON_MISSING");
    expect(() =>
      planGhImport({ ...ghManifest(), targetTermId: "different" }, ghSnapshot()),
    ).toThrow("El término no corresponde a la base de destino revisada");
  });
  it("reconoce el crédito existente y no reactiva uno revertido", () => {
    const snapshot = ghSnapshot();
    const manifest = ghManifest();
    const activity = first(manifest.activities);
    snapshot.occasions = [
      {
        id: "occasion-test",
        legacy_id: legacyKey(manifest, activity),
        title: activity.title,
        kind: "ACTIVITY",
        category: "OTHER",
        new_members_only: true,
        status: "CLOSED",
        points: 30,
        starts_at: "2025-09-08T05:00:00Z",
        ends_at: "2025-09-11T05:00:00Z",
      },
    ];
    snapshot.checkIns = [
      {
        id: "check-test",
        person_id: "person-test",
        occasion_id: "occasion-test",
        status: "APPROVED",
      },
    ];
    snapshot.entries = [
      {
        id: "credit-test",
        person_id: "person-test",
        check_in_id: "check-test",
        kind: "CHECKIN",
        points: 30,
        reason: "Prueba",
        reversal_of_id: null,
      },
    ];
    expect(row(snapshot)).toMatchObject({ action: "EXISTS", points: 0 });
    snapshot.entries.push({
      ...first(snapshot.entries),
      id: "reversal-test",
      kind: "REVERSAL",
      points: -30,
      reversal_of_id: "credit-test",
    });
    expect(row(snapshot)?.reason).toBe("EXISTING_CHECKIN_CONFLICT");
  });
  it("distingue Wordle de créditos manuales que requieren revisión", () => {
    const snapshot = ghSnapshot();
    snapshot.entries = [
      {
        id: "entry-test",
        person_id: "person-test",
        check_in_id: null,
        kind: "WORDLE",
        points: 10,
        reason: "Prueba",
        reversal_of_id: null,
      },
    ];
    expect(row(snapshot)?.action).toBe("ADD");
    first(snapshot.entries).kind = "ADJUSTMENT";
    expect(row(snapshot)?.reason).toBe("MANUAL_CREDIT_REVIEW");
  });
  it("bloquea cierres, evaluaciones insuficientes y conflictos de reglas", () => {
    const snapshot = ghSnapshot();
    first(snapshot.terms).points_closed_at = "2025-09-12";
    expect(row(snapshot)?.reason).toBe("TERM_CLOSED");
    first(snapshot.terms).points_closed_at = null;
    snapshot.groups = [
      { id: "group-test", code: "DECORACION", name: "Decoración", kind: "NEW_MEMBER_TASK" },
    ];
    snapshot.groupMemberships = [
      {
        id: "gm-test",
        group_id: "group-test",
        person_id: "person-test",
        evaluation: "INSUFFICIENT",
        left_at: null,
      },
    ];
    expect(row(snapshot)?.reason).toBe("EVIDENCE_MEMBERSHIP_CONFLICT");
    const manifest = { ...ghManifest(), permanenceRules: referenceGeneralRules(3) };
    snapshot.rules = [
      {
        id: "rule-test",
        key: first(manifest.permanenceRules).key,
        weight: 9,
        computation: "CHECKIN_COUNT",
        params: first(manifest.permanenceRules).params,
        applies_to: "ALL",
      },
    ];
    expect(row(snapshot, manifest)?.reason).toBe("PERMANENCE_RULE_CONFLICT");
  });
  it("el hash ignora la hora de consulta y el orden de claves JSON", () => {
    const snapshot = ghSnapshot();
    const manifest = ghManifest();
    const { planHash } = planGhImport(manifest, snapshot);
    const later = { ...snapshot, queriedAt: "2025-09-14T19:00:00Z" };
    expect(planGhImport(manifest, later).planHash).toBe(planHash);
    const reordered = keysReversed(manifest);
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(manifest));
    expect(planGhImport(reordered, keysReversed(snapshot)).planHash).toBe(planHash);
  });
});
