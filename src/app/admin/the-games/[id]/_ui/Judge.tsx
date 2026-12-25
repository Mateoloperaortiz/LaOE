import {
  type JudgeMatchupPowers,
  judgeStage,
  LATE_START_SECONDS,
  type MatchupView,
  POWER_EFFECTS,
  POWER_SLUGS,
  type Power,
  type PowerEffect,
  type PowerSide,
  powerName,
} from "@/modules/competition";
import { CuentaRival } from "@/modules/competition/components/CuentaRival";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { judgePowerAction, judgeResultAction } from "../actions";
import { OUTCOME_BUTTON_ORDER, outcomeInline, outcomeLabel } from "./shared";

// Un enfrentamiento en la pantalla del líder de base (ADR-089, ADR-098, ADR-106). La base empieza
// con la rotación: mientras los poderes sigan abiertos, el líder registra las tarjetas que recibe y
// los confirma con un aviso. Cada resultado pide confirmar, con el oficial que dejaría, y queda
// bloqueado para el líder. Si alguien registró un poder, se confirma antes del resultado.

const points = (value: number) => value.toLocaleString("es-CO");
const teamOn = (matchup: MatchupView, side: PowerSide) =>
  side === "A" ? matchup.teamA : matchup.teamB;
const rivalOf = (matchup: MatchupView, side: PowerSide) =>
  side === "A" ? matchup.teamB : matchup.teamA;

function effectLabel(effect: Exclude<PowerEffect, "APPLIED">): string {
  return tLabels("T-3047", POWER_EFFECTS)[effect] ?? effect;
}

export function PowerMedal({ power, size = 48 }: { power: Power; size?: number }) {
  return (
    // biome-ignore lint/performance/noImgElement: son archivos estáticos de 256 px, ya optimizados.
    <img
      src={`/the-games/poderes/${POWER_SLUGS[power]}.webp`}
      alt=""
      width={size}
      height={size}
      className="shrink-0"
    />
  );
}

function Team({ team }: { team: MatchupView["teamA"] }) {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="inline-block size-5 shrink-0 rounded-full border border-borde"
        style={team.color ? { backgroundColor: team.color } : undefined}
      />
      <span className="tabular-nums text-tinta-suave">{team.number}</span>
      <span className="text-xl font-semibold">{team.name}</span>
    </span>
  );
}

function Hidden({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}

type PowerUse = JudgeMatchupPowers["uses"][number];
type FormIds = { competitionId: string; matchupId: string };

/** El poder ya registrado de un equipo, que se puede quitar antes de confirmar. */
function RegisteredPower({ ids, use }: { ids: FormIds; use: PowerUse }) {
  return (
    <div className="flex items-center gap-3">
      <PowerMedal power={use.power} />
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{powerName(use.power)}</span>
        <span className="text-sm text-tinta-suave">
          {t("T-3102", { hora: formatTime(use.receivedAt) })}
        </span>
        {use.state !== "ACTIVE" ? <span className="text-sm">{effectLabel(use.state)}</span> : null}
      </div>
      <ActionForm action={judgePowerAction} className="ml-auto">
        <Hidden values={{ ...ids, operation: "withdraw", useId: use.id }} />
        <AdminSubmitButton className="boton-secundario min-h-11">{t("T-3103")}</AdminSubmitButton>
      </ActionForm>
    </div>
  );
}

/** Las tarjetas entregadas de un equipo, para registrar la que traiga. */
function PowerCards({
  ids,
  team,
  available,
}: {
  ids: FormIds;
  team: MatchupView["teamA"];
  available: JudgeMatchupPowers["available"][PowerSide];
}) {
  return (
    <ul className="flex flex-col gap-2">
      {available.map((item) => (
        <li key={item.power}>
          <details className="rounded-lg border border-borde p-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
              <PowerMedal power={item.power} size={40} />
              {t("T-3098", { poder: powerName(item.power), n: item.count })}
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <p>{t("T-3099", { poder: powerName(item.power), equipo: team.name })}</p>
              <p className="text-sm text-tinta-suave">{t("T-3100")}</p>
              <ActionForm action={judgePowerAction}>
                <Hidden
                  values={{
                    ...ids,
                    operation: "declare",
                    teamId: team.id,
                    teamName: team.name,
                    power: item.power,
                  }}
                />
                <AdminSubmitButton className="boton-primario min-h-11 w-full">
                  {t("T-3101")}
                </AdminSubmitButton>
              </ActionForm>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Mientras los poderes siguen abiertos: los de cada equipo y el aviso para confirmarlos. */
function OpenPowers({
  ids,
  matchup,
  powers,
}: {
  ids: FormIds;
  matchup: MatchupView;
  powers: JudgeMatchupPowers | undefined;
}) {
  return (
    <>
      <section className="flex flex-col gap-4" aria-labelledby={`poderes-${matchup.id}`}>
        <h3 id={`poderes-${matchup.id}`} className="font-semibold">
          {t("T-3096")}
        </h3>
        {(["A", "B"] as const).map((side) => {
          const team = teamOn(matchup, side);
          const use = powers?.uses.find((item) => item.side === side);
          const available = powers?.available[side] ?? [];
          return (
            <div key={side} className="flex flex-col gap-2">
              <p className="font-semibold">{team.name}</p>
              {use ? <RegisteredPower ids={ids} use={use} /> : null}
              {!use && available.length === 0 ? (
                <p className="text-sm text-tinta-suave">{t("T-3097")}</p>
              ) : null}
              {!use && available.length > 0 ? (
                <PowerCards ids={ids} team={team} available={available} />
              ) : null}
            </div>
          );
        })}
      </section>
      <details className="rounded-lg border-2 border-borde p-3">
        <summary className="boton-primario flex min-h-14 cursor-pointer items-center justify-center text-lg">
          {t("T-3104")}
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="font-semibold">{t("T-3105")}</p>
          <ActionForm action={judgePowerAction}>
            <Hidden values={{ ...ids, operation: "start" }} />
            <AdminSubmitButton className="boton-primario min-h-11 w-full">
              {t("T-3106")}
            </AdminSubmitButton>
          </ActionForm>
        </div>
      </details>
    </>
  );
}

/** Con los poderes cerrados: desde cuándo se juega, los usados y lo que pide cada uno en la cancha. */
function ClosedPowers({
  matchup,
  uses,
  serverNow,
}: {
  matchup: MatchupView;
  uses: PowerUse[];
  serverNow: string;
}) {
  const playingSince = matchup.outcome ? null : matchup.startedAt;
  return (
    <>
      {playingSince ? (
        <p className="text-sm text-tinta-suave">
          {t("T-3107", { hora: formatTime(playingSince) })}
        </p>
      ) : null}
      {uses.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {uses.map((use) => (
            <li key={use.id} className="flex items-center gap-3">
              <PowerMedal power={use.power} size={40} />
              <span className="flex flex-col">
                <span className="font-semibold">
                  {t("T-3118", {
                    poder: powerName(use.power),
                    equipo: teamOn(matchup, use.side).name,
                  })}
                </span>
                {use.state !== "ACTIVE" ? (
                  <span className="text-sm text-tinta-suave">{effectLabel(use.state)}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {playingSince
        ? uses
            .filter((use) => use.power === "LATE_START" && use.state === "ACTIVE")
            .map((use) => (
              <CuentaRival
                key={use.id}
                startsAt={new Date(
                  playingSince.getTime() + LATE_START_SECONDS * 1000,
                ).toISOString()}
                serverNow={serverNow}
                labels={{
                  waiting: t("T-3108", { equipo: rivalOf(matchup, use.side).name }),
                  ready: t("T-3109", { equipo: rivalOf(matchup, use.side).name }),
                }}
              />
            ))
        : null}
      {uses
        .filter((use) => use.power === "ONE_PLAYER_DOWN" && use.state === "ACTIVE")
        .map((use) => (
          <p key={use.id} className="rounded-lg border-2 border-oe-orange px-3 py-2 font-semibold">
            {t("T-3110", { equipo: rivalOf(matchup, use.side).name })}
          </p>
        ))}
    </>
  );
}

/** Un botón por resultado, que muestra el oficial que dejaría y pide confirmar. */
function ResultChoices({
  ids,
  matchup,
  preview,
  powersOpen,
}: {
  ids: FormIds;
  matchup: MatchupView;
  preview: JudgeMatchupPowers["preview"];
  powersOpen: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {OUTCOME_BUTTON_ORDER.map((outcome) => {
        const label = outcomeLabel(matchup, outcome);
        const choice = preview?.[outcome];
        return (
          <details key={outcome} name={`resultado-${matchup.id}`}>
            <summary className="boton-secundario flex min-h-14 w-full cursor-pointer items-center justify-center text-lg">
              {label}
            </summary>
            <div className="mt-2 flex flex-col gap-3 rounded-lg border-2 border-oe-orange p-3">
              <p className="font-semibold">
                {t("T-3196", { resultado: outcomeInline(matchup, outcome) })}
              </p>
              {choice ? (
                <p className="text-sm">
                  {t("T-3111", {
                    resultado: outcomeInline(matchup, choice.official),
                    puntosA: points(choice.points.a),
                    puntosB: points(choice.points.b),
                  })}
                </p>
              ) : null}
              {powersOpen ? <p className="text-sm">{t("T-3197")}</p> : null}
              <ActionForm action={judgeResultAction}>
                <Hidden values={{ ...ids, outcome, label }} />
                <AdminSubmitButton className="boton-primario min-h-14 w-full text-lg">
                  {t("T-3198")}
                </AdminSubmitButton>
              </ActionForm>
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** El resultado de la cancha y el oficial, con los puntos de cada equipo. */
function PowerOutcome({
  matchup,
  detail,
}: {
  matchup: MatchupView;
  detail: NonNullable<MatchupView["powerDetail"]>;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-oe-yellow-soft px-3 py-2 text-oe-navy">
      <p className="font-semibold">
        {t("T-3112", {
          cancha: outcomeInline(matchup, detail.sporting),
          oficial: outcomeInline(matchup, detail.official),
        })}
      </p>
      {(["A", "B"] as const).map((side) => {
        const row = detail.teams[side];
        return (
          <p key={side}>
            {row.bonus > 0
              ? t("T-3113", {
                  equipo: teamOn(matchup, side).name,
                  total: points(row.total),
                  base: points(row.base),
                  bono: points(row.bonus),
                })
              : t("T-3114", { equipo: teamOn(matchup, side).name, total: points(row.total) })}
          </p>
        );
      })}
    </div>
  );
}

export function JudgeMatchup({
  competitionId,
  matchup,
  powers,
  serverNow,
  macroLabel,
}: {
  competitionId: string;
  matchup: MatchupView;
  powers: JudgeMatchupPowers | undefined;
  serverNow: string;
  macroLabel: string;
}) {
  const uses = powers?.uses ?? [];
  const normal = matchup.base.kind === "NORMAL";
  const stage = judgeStage({
    normal,
    powersClosed: matchup.startedAt !== null,
    recorded: matchup.outcome !== null,
    declared: uses.length,
    available: (powers?.available.A.length ?? 0) + (powers?.available.B.length ?? 0),
  });
  const ids = { competitionId, matchupId: matchup.id };
  return (
    <section
      id={`m-${matchup.id}`}
      aria-label={`${matchup.base.name}: ${matchup.teamA.name} · ${matchup.teamB.name}`}
      className="flex scroll-mt-4 flex-col gap-4 rounded-xl border-2 border-borde bg-fondo p-4"
    >
      <p className="text-sm text-tinta-suave">
        {matchup.base.name}
        {normal ? "" : ` · ${macroLabel}`}
      </p>
      <Team team={matchup.teamA} />
      <Team team={matchup.teamB} />

      {stage.powers ? (
        <OpenPowers ids={ids} matchup={matchup} powers={powers} />
      ) : (
        <ClosedPowers matchup={matchup} uses={uses} serverNow={serverNow} />
      )}

      {stage.confirmFirst ? <p className="font-semibold">{t("T-3201")}</p> : null}

      {stage.results ? (
        <ResultChoices
          ids={ids}
          matchup={matchup}
          preview={powers?.preview ?? null}
          powersOpen={stage.powers}
        />
      ) : null}

      {stage.locked && matchup.outcome ? (
        <p className="rounded-lg border-2 border-titulo px-3 py-2 font-semibold">
          {t("T-3199", { resultado: outcomeLabel(matchup, matchup.outcome) })}
        </p>
      ) : null}

      {matchup.powerDetail ? <PowerOutcome matchup={matchup} detail={matchup.powerDetail} /> : null}
    </section>
  );
}
