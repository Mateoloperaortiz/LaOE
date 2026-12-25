import { tList } from "@/shared/copy";
import type { RuleInput } from "./params";

// Tablas de referencia (12-permanencia, transcritas de las hojas de GH y del comité A3, ADR-036):
// GH las carga en un término con un botón y las ajusta. Los eventos 1 y 2 de A3 no se cargan porque
// todavía no tienen peso. Las esperadas (10 integraciones, 3 partidos) son provisionales (ADR-036).

type ReferenceRule = Omit<RuleInput, "description" | "sortOrder">;

function inOrder(rules: ReferenceRule[]): RuleInput[] {
  return rules.map((rule, index) => ({ ...rule, description: "", sortOrder: index }));
}

/** La tabla general de 2026-2: veteranos suman 50 y nuevos 45 (con tres GT, el máximo de veteranos). */
export function referenceGeneralRules(assembliesForCredit: number): RuleInput[] {
  const keys = tList("T-842");
  const names = tList("T-125");
  return inOrder([
    {
      key: keys[0],
      label: names[0],
      weight: 10,
      appliesTo: "ALL",
      computation: "CHECKIN_COUNT",
      params: {
        category: "INTEGRATION",
        newMembersOnly: "EXCLUDE",
        committee: "ANY",
        perUnit: 2,
        expectedCount: 10,
      },
    },
    {
      key: keys[1],
      label: names[1],
      weight: 10,
      appliesTo: "ALL",
      computation: "CHECKIN_THRESHOLD",
      params: {
        kind: "ASSEMBLY",
        committee: "ANY",
        newMembersOnly: "ANY",
        minCount: assembliesForCredit,
      },
    },
    {
      key: keys[2],
      label: names[2],
      weight: 8,
      appliesTo: "VETERAN",
      computation: "GROUP_EVALUATED",
      params: {
        groupKind: "GT_MACROEVENT",
        mode: "TIERS",
        tiers: [
          { count: 1, value: 4 },
          { count: 2, value: 6 },
          { count: 3, value: 8 },
        ],
      },
    },
    {
      key: keys[3],
      label: names[3],
      weight: 5,
      appliesTo: "ALL",
      computation: "GROUP_EVALUATED",
      // Un GT de macroevento acreditado cumple el GAP (ADR-071).
      params: { groupKind: "GAP", mode: "FIXED", alsoCounts: ["GT_MACROEVENT"] },
    },
    {
      key: keys[4],
      label: names[4],
      weight: 6,
      appliesTo: "VETERAN",
      computation: "GROUP_EVALUATED",
      params: { groupKind: "GAP_OE", mode: "PER_GROUP", perGroup: 3 },
    },
    {
      key: keys[5],
      label: names[5],
      weight: 6,
      appliesTo: "VETERAN",
      computation: "GROUP_EVALUATED",
      params: { groupKind: "WORK_COMMITTEE", mode: "FIXED" },
    },
    {
      key: keys[6],
      label: names[6],
      weight: 5,
      appliesTo: "ALL",
      computation: "COMPOSITE",
      params: {
        checkIns: {
          category: "ATHLETIC_MATCH",
          committee: "ANY",
          newMembersOnly: "ANY",
          minCount: 3,
          expectedCount: 3,
        },
        group: { groupKind: "BARRA_BRAVA" },
      },
    },
    {
      key: keys[7],
      label: names[7],
      weight: 10,
      appliesTo: "NEW",
      computation: "GROUP_EVALUATED",
      params: { groupKind: "NEW_MEMBER_TASK", mode: "FIXED" },
    },
    {
      key: keys[8],
      label: names[8],
      weight: 5,
      appliesTo: "NEW",
      computation: "CHECKIN_COUNT",
      params: {
        category: "INTEGRATION",
        newMembersOnly: "ONLY",
        committee: "ANY",
        perUnit: 5,
        expectedCount: 1,
      },
    },
  ]);
}

/** La tabla del comité A3: reuniones (tasa), puntaje del líder y convivencia obligatoria; suma 30. */
export function referenceCommitteeRules(): RuleInput[] {
  const names = tList("T-841");
  return inOrder([
    {
      key: "reuniones",
      label: names[0],
      weight: 15,
      appliesTo: "ALL",
      computation: "CHECKIN_RATE",
      params: { category: "COMMITTEE_MEETING", committee: "OWN" },
    },
    {
      key: "subcomite-liderazgo-destacado",
      label: names[1],
      weight: 10,
      appliesTo: "ALL",
      computation: "LEADER_SCORE",
      params: { mandatory: false },
    },
    {
      key: "convivencia",
      label: names[2],
      weight: 5,
      appliesTo: "ALL",
      computation: "LEADER_SCORE",
      params: { mandatory: true },
    },
  ]);
}
