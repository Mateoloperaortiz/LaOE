import "server-only";
import { formChecked, formOptional, formText } from "@/app/_lib/form";
import { OCCASION_CATEGORIES } from "@/modules/participation";
import {
  APPLIES_TO,
  COMMITTEE_FILTERS,
  COMPUTATIONS,
  type Computation,
  GROUP_MODES,
  NEW_MEMBERS_FILTERS,
  type Rule,
  type RuleInputValues,
  WORK_GROUP_KINDS,
} from "@/modules/permanence";
import type { ReglaFormLabels, ReglaFormValues } from "@/modules/permanence/components/ReglaForm";
import { t, tLabels, tList } from "@/shared/copy";

// Ayudas del editor de reglas compartidas por GH (/admin/permanencia/reglas) y el líder
// (/admin/comites/[slug]/permanencia).

// Las siete categorías que admite una regla (`src/modules/permanence/domain/params.ts`): las de una
// ocasión menos `INDUCTION`. Su etiqueta se lee por valor con el par de las ocho (ADR-126).
const CATEGORIES = [
  "INTEGRATION",
  "ATHLETIC_MATCH",
  "COMMITTEE_MEETING",
  "TALK",
  "WORKSHOP",
  "SOCIAL",
  "OTHER",
] as const;
const KINDS = ["ACTIVITY", "ASSEMBLY", "EDITION_SESSION"] as const;

/** Las opciones de un select, con la etiqueta de cada valor leída por valor. */
function labeled<Value extends string>(
  values: readonly Value[],
  labels: Readonly<Record<Value, string>>,
) {
  return values.map((value) => ({ value, label: labels[value] ?? value }));
}

export function reglaFormLabels(): ReglaFormLabels {
  const names = tLabels("T-718", COMPUTATIONS);
  const helps = tLabels("T-719", COMPUTATIONS);
  return {
    fields: tList("T-716"),
    appliesTo: labeled(APPLIES_TO, tLabels("T-717", APPLIES_TO)),
    computations: COMPUTATIONS.map((value) => ({
      value,
      label: names[value] ?? value,
      help: helps[value] ?? "",
    })),
    occasionParams: tList("T-720"),
    newMembersFilters: labeled(NEW_MEMBERS_FILTERS, tLabels("T-721", NEW_MEMBERS_FILTERS)),
    committeeFilters: labeled(COMMITTEE_FILTERS, tLabels("T-722", COMMITTEE_FILTERS)),
    categories: labeled(CATEGORIES, tLabels("T-566", OCCASION_CATEGORIES)),
    kinds: labeled(KINDS, tLabels("T-564", KINDS)),
    any: t("T-740"),
    groupParams: tList("T-723"),
    groupModes: labeled(GROUP_MODES, tLabels("T-724", GROUP_MODES)),
    groupKinds: labeled(WORK_GROUP_KINDS, tLabels("T-725", WORK_GROUP_KINDS)),
    eitherEvidence: t("T-4858"),
    alsoCounts: t("T-2615"),
    alsoCountsHelp: t("T-2616"),
    mandatory: t("T-726"),
    tiersHelp: t("T-727"),
    expectedHelp: t("T-728"),
    save: t("T-253"),
    cancel: t("T-254"),
  };
}

type Params = Record<string, unknown>;

/** Una lista queda separada por comas, como la parte `ReglaForm`. */
function paramTexts(params: object): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      value === undefined || value === null ? "" : String(value),
    ]),
  );
}

function ruleParamTexts(rule: Rule): Record<string, string> {
  switch (rule.computation) {
    case "COMPOSITE": {
      const { checkIns, group, eitherEvidence } = rule.params;
      return paramTexts({ ...checkIns, ...group, eitherEvidence });
    }
    case "GROUP_EVALUATED": {
      const { tiers } = rule.params;
      const lines = tiers?.map((tier) => `${tier.count} ${tier.value}`).join("\n");
      return paramTexts(tiers ? { ...rule.params, tiers: lines } : rule.params);
    }
    default:
      return paramTexts(rule.params);
  }
}

/** Valores del formulario a partir de una regla guardada (los tramos se muestran como líneas "cantidad valor"). */
export function reglaFormValues(rule: Rule | null): ReglaFormValues {
  if (!rule) {
    return {
      id: null,
      key: "",
      label: "",
      description: "",
      weight: "",
      appliesTo: "ALL",
      computation: "CHECKIN_COUNT",
      sortOrder: "0",
      params: {},
    };
  }
  return {
    id: rule.id,
    key: rule.key,
    label: rule.label,
    description: rule.description,
    weight: String(rule.weight),
    appliesTo: rule.appliesTo,
    computation: rule.computation,
    sortOrder: String(rule.sortOrder),
    params: ruleParamTexts(rule),
  };
}

function optionalNumber(formData: FormData, name: string): number | undefined {
  const value = formText(formData, name);
  return value === "" ? undefined : Number(value);
}

function occasionFilter(formData: FormData, committeeScoped: boolean) {
  return {
    category: formOptional(formData, "category"),
    kind: formOptional(formData, "kind"),
    committee: committeeScoped ? formOptional(formData, "committee") : "ANY",
    newMembersOnly: formOptional(formData, "newMembersOnly"),
    expectedCount: optionalNumber(formData, "expectedCount"),
  };
}

function tiers(formData: FormData) {
  return formText(formData, "tiers")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [count, value] = line.split(/[\s,;]+/);
      return { count: Number(count), value: Number(value) };
    });
}

function paramsFromForm(
  formData: FormData,
  computation: Computation,
  committeeScoped: boolean,
): Params {
  switch (computation) {
    case "CHECKIN_COUNT":
      return {
        ...occasionFilter(formData, committeeScoped),
        perUnit: optionalNumber(formData, "perUnit"),
      };
    case "CHECKIN_THRESHOLD":
      return {
        ...occasionFilter(formData, committeeScoped),
        minCount: optionalNumber(formData, "minCount"),
      };
    case "CHECKIN_RATE":
      return {
        category: formOptional(formData, "category") ?? "COMMITTEE_MEETING",
        committee: "OWN",
      };
    case "GROUP_EVALUATED": {
      const mode = formOptional(formData, "mode") ?? "FIXED";
      return {
        groupKind: formOptional(formData, "groupKind"),
        code: formOptional(formData, "code"),
        mode,
        perGroup: mode === "PER_GROUP" ? optionalNumber(formData, "perGroup") : undefined,
        tiers: mode === "TIERS" ? tiers(formData) : undefined,
        alsoCounts: formData.getAll("alsoCounts").filter((value) => typeof value === "string"),
      };
    }
    case "COMPOSITE":
      return {
        eitherEvidence: formChecked(formData, "eitherEvidence") ? true : undefined,
        checkIns: {
          ...occasionFilter(formData, committeeScoped),
          minCount: optionalNumber(formData, "minCount"),
        },
        group: {
          groupKind: formOptional(formData, "groupKind"),
          code: formOptional(formData, "code"),
        },
      };
    case "LEADER_SCORE":
      return { mandatory: formChecked(formData, "mandatory") };
    default:
      return {};
  }
}

/** Arma la entrada de la regla desde el formulario; la validación final es de `ruleInputSchema`. */
export function ruleInputFromForm(formData: FormData, committeeScoped: boolean): RuleInputValues {
  const computation = formText(formData, "computation") as Computation;
  const params = paramsFromForm(formData, computation, committeeScoped);
  return {
    key: formText(formData, "key"),
    label: formText(formData, "label"),
    description: formText(formData, "description"),
    weight: Number(formText(formData, "weight")),
    appliesTo: (formOptional(formData, "appliesTo") ?? "ALL") as RuleInputValues["appliesTo"],
    computation,
    // Por JSON se van las claves sin valor, también las anidadas.
    params: JSON.parse(JSON.stringify(params)),
    sortOrder: Number(formText(formData, "sortOrder") || "0"),
  };
}
