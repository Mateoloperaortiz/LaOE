"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCompetitionOperator, requireCompetitionStaff } from "@/app/_authz/competition";
import { rejectionMessage } from "@/app/_lib/action";
import { formOptional, formRaw, formText } from "@/app/_lib/form";
import {
  type CompetitionActor,
  dayName,
  declarePowerAs,
  type IssuedCode,
  importCaptainsAs,
  importDayScheduleAs,
  importJuryScoresAs,
  importPowerGrantsAs,
  importStaffSheetAs,
  issueTeamCodesAs,
  POWER_TYPES,
  powerName,
  recordResultAs,
  revertPowerUseAs,
  startMatchupAs,
} from "@/modules/competition";
import type { ImportCaptainsState } from "@/modules/competition/components/ImportarCapitanes";
import type { ImportDayState } from "@/modules/competition/components/ImportarJornada";
import type { ImportJuryState } from "@/modules/competition/components/ImportarJurado";
import type {
  ImportStaffState,
  StaffPreviewState,
} from "@/modules/competition/components/ImportarPersonal";
import type { ImportPowersState } from "@/modules/competition/components/ImportarPoderes";
import { t, tList } from "@/shared/copy";
import { cuid, OPERATIONS, type OperationName, outcomeSchema } from "./operations";

// Acciones del panel de The Games (ADR-089, ADR-091): cada POST vuelve a comprobar el rol en la
// competencia y el dominio lo relee dentro de la transacción. Vuelven a la pestaña de origen con
// `?guardado=1` o `?error=…`.

const AREAS = [
  "resumen",
  "equipos",
  "bases",
  "personal",
  "rotaciones",
  "resultados",
  "posiciones",
  "extras",
  "anuncios",
  "apuestas",
  "poderes",
] as const;

const inputSchema = z.object({
  competitionId: cuid,
  area: z.enum(AREAS).default("resumen"),
  operation: z.custom<OperationName>((name) => Object.hasOwn(OPERATIONS, String(name))),
});

/** La competencia del formulario y el actor, si la opera. `null` si el identificador no es válido. */
async function operatorOf(form: FormData, area: (typeof AREAS)[number]) {
  const id = cuid.safeParse(formText(form, "competitionId"));
  if (!id.success) return null;
  const base = `/admin/the-games/${id.data}`;
  const { commandActor } = await requireCompetitionOperator(id.data, `${base}?area=${area}`);
  return { id: id.data, base, commandActor };
}

/** Lo mismo para la pantalla del juez, donde basta con ser parte del personal. */
async function judgeOf(form: FormData) {
  const id = cuid.safeParse(formText(form, "competitionId"));
  if (!id.success) redirect("/admin");
  const base = `/admin/the-games/${id.data}/juez`;
  const { commandActor } = await requireCompetitionStaff(id.data, base);
  return { id: id.data, base, commandActor };
}

/** Una importación que se guarda vuelve a su pestaña con el resumen, que solo lleva conteos. La que no,
 *  devuelve los problemas y lo pegado para corregirlo. */
function finishImport(base: string, area: (typeof AREAS)[number], aviso: string): never {
  revalidatePath(base);
  redirect(`${base}?${new URLSearchParams({ area, aviso })}`);
}

/** El despachador de todas las operaciones del panel del operador (`operations.ts`). */
export async function competitionAction(form: FormData): Promise<void> {
  const parsed = inputSchema.safeParse({
    competitionId: formText(form, "competitionId"),
    area: formText(form, "area") || undefined,
    operation: formText(form, "operation"),
  });
  if (!parsed.success) redirect("/admin/the-games");
  const input = parsed.data;
  const base = `/admin/the-games/${input.competitionId}`;
  const access = await requireCompetitionOperator(input.competitionId, base);
  const query = new URLSearchParams({ area: input.area });
  const rotation = formText(form, "back-rotation");
  if (rotation) query.set("rotacion", rotation);
  try {
    const actor = await access.commandActor();
    const outcome = await OPERATIONS[input.operation](actor, input.competitionId, form);
    if (outcome) query.set(...outcome);
    else query.set("guardado", "1");
  } catch (error) {
    query.set("error", rejectionMessage(error, t("T-260")));
  }
  revalidatePath(base);
  redirect(`${base}?${query}`);
}

/** El juez registra un desenlace; el dominio limita a su base y a la rotación en curso. */
export async function judgeResultAction(form: FormData): Promise<void> {
  const { id, base, commandActor } = await judgeOf(form);
  const query = new URLSearchParams();
  try {
    const outcome = outcomeSchema.parse(formText(form, "outcome"));
    await recordResultAs(await commandActor(), id, {
      matchupId: formText(form, "matchupId"),
      outcome,
    });
    query.set("guardado", formText(form, "label"));
  } catch (error) {
    query.set("error", rejectionMessage(error, t("T-260")));
  }
  redirect(`${base}?${query}`);
}

/** Poderes en la pantalla del juez (ADR-098, ADR-106): registrar la tarjeta que le entregan, quitarla
 *  antes de confirmar y confirmar los poderes (la operación `start`). */
export async function judgePowerAction(form: FormData): Promise<void> {
  const { id, base, commandActor } = await judgeOf(form);
  const matchupId = formText(form, "matchupId");
  const query = new URLSearchParams();
  try {
    const operation = z.enum(["declare", "withdraw", "start"]).parse(formText(form, "operation"));
    const actor = await commandActor();
    if (operation === "declare") {
      const power = z.enum(POWER_TYPES).parse(formText(form, "power"));
      await declarePowerAs(actor, id, {
        matchupId,
        teamId: formText(form, "teamId"),
        power,
      });
      query.set(
        "aviso",
        t("T-3115", {
          poder: powerName(power),
          equipo: formText(form, "teamName"),
        }),
      );
    } else if (operation === "withdraw") {
      await revertPowerUseAs(actor, id, { useId: formText(form, "useId") });
      query.set("aviso", t("T-3116"));
    } else {
      await startMatchupAs(actor, id, matchupId);
      query.set("aviso", t("T-3117"));
    }
  } catch (error) {
    query.set("error", rejectionMessage(error, t("T-260")));
  }
  const anchor = cuid.safeParse(matchupId).success ? `#m-${matchupId}` : "";
  redirect(`${base}?${query}${anchor}`);
}

/** Emite los códigos de equipo y los devuelve una sola vez al navegador, que arma las tarjetas: nunca
 *  viajan en una URL ni quedan en la auditoría. */
export async function issueCodesAction(
  _previous: { codes: IssuedCode[]; error: string | null },
  form: FormData,
): Promise<{ codes: IssuedCode[]; error: string | null }> {
  const operator = await operatorOf(form, "equipos");
  if (!operator) return { codes: [], error: t("T-2764") };
  try {
    const codes = await issueTeamCodesAs(
      await operator.commandActor(),
      operator.id,
      formText(form, "scope") !== "all",
    );
    revalidatePath(operator.base);
    return { codes, error: null };
  } catch (error) {
    return { codes: [], error: rejectionMessage(error) };
  }
}

/** Importa una jornada desde la hoja pegada (ADR-094). */
export async function importDayAction(
  previous: ImportDayState,
  form: FormData,
): Promise<ImportDayState> {
  const operator = await operatorOf(form, "rotaciones");
  if (!operator) return { ...previous, errors: [t("T-2764")], warnings: [] };
  const day = Number(formText(form, "day"));
  const state = {
    text: formRaw(form, "text"),
    minutes: formText(form, "plannedMinutes"),
    attempt: previous.attempt + 1,
  };
  try {
    const result = await importDayScheduleAs(await operator.commandActor(), operator.id, {
      day,
      plannedMinutes: Number(state.minutes),
      text: state.text,
      confirmWarnings: form.get("confirmWarnings") === "on",
    });
    if (!result.saved) return { ...state, errors: result.errors, warnings: result.warnings };
    finishImport(
      operator.base,
      "rotaciones",
      t("T-2908", {
        dia: day,
        rotaciones: result.rotations,
        enfrentamientos: result.matchups,
        equipos: result.teamsCreated,
        bases: result.basesCreated,
      }),
    );
  } catch (error) {
    return { ...state, errors: [rejectionMessage(error, t("T-260"))], warnings: [] };
  }
}

/** Una carga que solo lleva la hoja pegada. `save` devuelve el resumen o, si no guardó, los problemas. */
async function importSheet(
  previous: ImportCaptainsState | ImportPowersState,
  form: FormData,
  area: (typeof AREAS)[number],
  save: (
    actor: CompetitionActor,
    id: string,
    input: { text: string },
  ) => Promise<{ notice: string } | { errors: string[] }>,
): Promise<ImportCaptainsState & ImportPowersState> {
  const operator = await operatorOf(form, area);
  if (!operator) return { ...previous, errors: [t("T-2764")] };
  const state = { text: formRaw(form, "text"), attempt: previous.attempt + 1 };
  try {
    const result = await save(await operator.commandActor(), operator.id, { text: state.text });
    if ("errors" in result) return { ...state, errors: result.errors };
    finishImport(operator.base, area, result.notice);
  } catch (error) {
    return { ...state, errors: [rejectionMessage(error, t("T-260"))] };
  }
}

/** Carga los capitanes pegando tres columnas de la hoja de la OE (ADR-095). */
export async function importCaptainsAction(
  previous: ImportCaptainsState,
  form: FormData,
): Promise<ImportCaptainsState> {
  return importSheet(previous, form, "equipos", async (actor, id, input) => {
    const result = await importCaptainsAs(actor, id, input);
    if (!result.saved) return { errors: result.errors };
    return { notice: t("T-3021", { capitanes: result.captains, equipos: result.teams }) };
  });
}

/** Carga el reparto de poderes pegando tres columnas. */
export async function importPowersAction(
  previous: ImportPowersState,
  form: FormData,
): Promise<ImportPowersState> {
  return importSheet(previous, form, "poderes", async (actor, id, input) => {
    const result = await importPowerGrantsAs(actor, id, input);
    if (!result.saved) return { errors: result.errors };
    return { notice: t("T-3068", { tarjetas: result.grants, equipos: result.teams }) };
  });
}

/** La revisión del personal como la muestra la pantalla: cada base con sus cuatro funciones. */
function staffPreviewState(
  result: Awaited<ReturnType<typeof importStaffSheetAs>>,
  day: 1 | 2,
): StaffPreviewState | null {
  if (!result.preview) return null;
  const [lider, calificador, veedores, vars] = tList("T-3155");
  const empty = t("T-3159");
  const names = (items: string[]) => (items.length > 0 ? items.join(", ") : empty);
  const { summary } = result;
  return {
    summary: t("T-3130", {
      bases: summary.bases,
      lideres: summary.leaders,
      calificadores: summary.graders,
      veedores: summary.overseers,
      var: summary.vars,
    }),
    changes: t("T-3131", { entran: summary.added, salen: summary.removed, siguen: summary.kept }),
    warnings: result.preview.warnings,
    partial: result.preview.partial,
    removals: result.preview.removals,
    bases: result.preview.bases.map((base) => ({
      name: base.name,
      location: base.location,
      roles: [
        { label: lider, names: names(base.leaders) },
        { label: calificador, names: names(base.graders) },
        { label: veedores, names: names(base.overseers) },
        { label: vars, names: names(base.vars) },
      ],
    })),
    canSave: summary.added > 0 || summary.removed > 0,
    save: t("T-3129", { dia: dayName(day) }),
  };
}

/** Revisa o guarda el personal de una jornada desde la hoja del GAP (ADR-101). Revisar devuelve la
 *  revisión con su huella; guardar la exige y vuelve a Personal con el resumen, sin nombres en la
 *  dirección. */
export async function importStaffAction(
  previous: ImportStaffState,
  form: FormData,
): Promise<ImportStaffState> {
  const operator = await operatorOf(form, "personal");
  if (!operator) return { ...previous, errors: [t("T-2764")] };
  const day = formText(form, "day") === "2" ? 2 : 1;
  const state: ImportStaffState = {
    attempt: previous.attempt + 1,
    day: `${day}`,
    text: formRaw(form, "text"),
    errors: [],
    notice: null,
    fingerprint: null,
    preview: null,
  };
  try {
    const result = await importStaffSheetAs(await operator.commandActor(), operator.id, {
      day,
      text: state.text,
      fingerprint:
        formText(form, "intent") === "apply" ? (formOptional(form, "fingerprint") ?? null) : null,
    });
    if (result.errors.length > 0) return { ...state, errors: result.errors };
    if (result.saved) {
      const aviso = result.unchanged
        ? t("T-3140")
        : t("T-3139", {
            dia: dayName(day),
            lideres: result.summary.leaders,
            apoyo: result.summary.graders + result.summary.overseers + result.summary.vars,
            bases: result.summary.bases,
          });
      finishImport(operator.base, "personal", aviso);
    }
    return {
      ...state,
      fingerprint: result.fingerprint,
      notice: result.stale ? t("T-3138") : null,
      preview: staffPreviewState(result, day),
    };
  } catch (error) {
    return { ...state, errors: [rejectionMessage(error, t("T-260"))] };
  }
}

/** Carga las notas de un jurado de The Challenge (ADR-103). */
export async function importJuryAction(
  previous: ImportJuryState,
  form: FormData,
): Promise<ImportJuryState> {
  const operator = await operatorOf(form, "extras");
  if (!operator) return { ...previous, errors: [t("T-2764")] };
  const state = {
    judge: formText(form, "judge"),
    text: formRaw(form, "text"),
    attempt: previous.attempt + 1,
  };
  try {
    const result = await importJuryScoresAs(await operator.commandActor(), operator.id, {
      extraId: formText(form, "extraId"),
      judge: state.judge,
      text: state.text,
    });
    if (!result.saved) return { ...state, errors: result.errors };
    finishImport(
      operator.base,
      "extras",
      t("T-3168", { jurado: result.judge, equipos: result.teams }),
    );
  } catch (error) {
    return { ...state, errors: [rejectionMessage(error, t("T-260"))] };
  }
}
