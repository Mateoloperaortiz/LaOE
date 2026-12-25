import { SelectField, TextAreaField, TextField } from "@/app/admin/_kit/fields";
import {
  type AnnouncementRow,
  type CompetitionRow,
  MARKET_STATUSES,
  type MarketView,
  type TeamRow,
} from "@/modules/competition";
import { AdminField, adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { optionsOf } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  activeTeams,
  OperationForm,
  type PanelContext,
  Section,
  Submit,
  TeamChip,
  teamOptions,
} from "./shared";

// Anuncios de la vitrina (ADR-089) y apuestas con puntos virtuales (ADR-091): el operador abre las
// apuestas y registra la de cada equipo con su código; la vitrina muestra la bolsa.

const ANNOUNCEMENT_LEVELS = ["INFO", "WARNING", "URGENT"] as const;

export function Announcements({
  context,
  announcements,
}: {
  context: PanelContext;
  announcements: AnnouncementRow[];
}) {
  const [hideLabel, showLabel] = tList("T-2862");
  const levels = tLabels("T-2860", ANNOUNCEMENT_LEVELS);
  return (
    <Section title={tList("T-2805")[8]}>
      <OperationForm
        context={context}
        operation="announce"
        className="grid max-w-3xl grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_10rem_auto]"
      >
        <TextAreaField
          id="announce-message"
          label={tList("T-2805")[8]}
          name="message"
          required
          maxLength={280}
          rows={2}
        />
        <SelectField
          id="announce-level"
          label=""
          name="level"
          aria-label={levels.INFO}
          options={optionsOf(ANNOUNCEMENT_LEVELS, levels)}
        />
        <Submit variant="primario">{t("T-2861")}</Submit>
      </OperationForm>
      {announcements.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2891")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
          {announcements.map((item) => (
            <li
              key={item.id}
              className={`flex flex-wrap items-center justify-between gap-3 py-3 ${item.active ? "" : "opacity-60"}`}
            >
              <span>
                <span className="text-sm text-tinta-suave">
                  {levels[item.level] ?? item.level} · {formatDateTime(item.createdAt)}
                </span>
                <span className="block">{item.message}</span>
              </span>
              <OperationForm
                context={context}
                operation="announcement-active"
                hidden={{ announcementId: item.id, active: item.active ? "false" : "true" }}
              >
                <Submit>{item.active ? hideLabel : showLabel}</Submit>
              </OperationForm>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function CreateMarket({ context, teams }: { context: PanelContext; teams: TeamRow[] }) {
  const [titleLabel, teamsLabel, closesAtLabel] = tList("T-2866");
  return (
    <OperationForm
      context={context}
      operation="create-market"
      className="flex max-w-3xl flex-col gap-3"
    >
      <TextField id="market-title" label={titleLabel} name="title" required maxLength={120} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{teamsLabel}</legend>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => (
            <label key={team.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="teamIds"
                value={team.id}
                className="size-5 accent-oe-navy"
              />
              <TeamChip team={team} />
            </label>
          ))}
        </div>
      </fieldset>
      <AdminField id="market-closes" label={closesAtLabel}>
        <input
          id="market-closes"
          name="closesAt"
          type="datetime-local"
          className={`${adminFieldClass} w-64`}
        />
      </AdminField>
      <div>
        <Submit variant="primario">{t("T-2865")}</Submit>
      </div>
    </OperationForm>
  );
}

/** La apuesta de un equipo, que registra el operador con el código del equipo. */
function PlaceBet({
  context,
  market,
  options,
  teams,
}: {
  context: PanelContext;
  market: MarketView;
  options: TeamRow[];
  teams: TeamRow[];
}) {
  const [teamLabel, codeLabel, pickLabel, stakeLabel] = tList("T-2871");
  return (
    <OperationForm
      context={context}
      operation="place-bet"
      hidden={{ marketId: market.id }}
      className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_1fr_7rem_auto]"
    >
      <SelectField
        id={`bet-team-${market.id}`}
        label={teamLabel}
        name="teamId"
        required
        options={teamOptions(teams)}
      />
      <AdminField id={`bet-code-${market.id}`} label={codeLabel}>
        <input
          id={`bet-code-${market.id}`}
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={`${adminFieldClass} font-mono uppercase`}
        />
      </AdminField>
      <SelectField
        id={`bet-pick-${market.id}`}
        label={pickLabel}
        name="pickTeamId"
        required
        options={teamOptions(options)}
      />
      <TextField
        id={`bet-stake-${market.id}`}
        label={stakeLabel}
        name="stake"
        type="number"
        min={1}
        required
      />
      <Submit variant="primario">{t("T-2870")}</Submit>
    </OperationForm>
  );
}

function Market({
  context,
  market,
  teams,
  bettingEnabled,
}: {
  context: PanelContext;
  market: MarketView;
  teams: TeamRow[];
  bettingEnabled: boolean;
}) {
  const states = tLabels("T-2867", MARKET_STATUSES);
  const [openLabel, closeLabel, cancelLabel] = tList("T-2868");
  const pool = [...market.pools.values()].reduce((sum, value) => sum + value, 0);
  const options = market.options.flatMap((id) => teams.find((team) => team.id === id) ?? []);
  const hidden = { marketId: market.id };
  const running = market.status === "OPEN" || market.status === "CLOSED";
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-borde bg-fondo p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold">{market.title}</h4>
        <span className="text-sm text-tinta-suave">
          {states[market.status] ?? market.status} · {t("T-2873", { n: pool })}
          {market.closesAt ? ` · ${formatDateTime(market.closesAt)}` : ""}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {options.map((team) => (
          <li key={team.id} className="flex items-center justify-between gap-2">
            <TeamChip team={team} />
            <span className="tabular-nums">
              {market.pools.get(team.id) ?? 0}
              {market.winnerTeamId === team.id ? " ★" : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {market.status === "DRAFT" ? (
          <OperationForm context={context} operation="market-open" hidden={hidden}>
            <Submit variant="primario">{openLabel}</Submit>
          </OperationForm>
        ) : null}
        {market.status === "OPEN" ? (
          <OperationForm context={context} operation="market-close" hidden={hidden}>
            <Submit>{closeLabel}</Submit>
          </OperationForm>
        ) : null}
        {running || market.status === "DRAFT" ? (
          <OperationForm context={context} operation="market-cancel" hidden={hidden}>
            <Submit variant="calido">{cancelLabel}</Submit>
          </OperationForm>
        ) : null}
      </div>
      {running ? (
        <OperationForm
          context={context}
          operation="market-resolve"
          hidden={hidden}
          className="flex flex-wrap items-end gap-3"
        >
          <SelectField
            id={`winner-${market.id}`}
            label={t("T-2869")}
            name="winnerTeamId"
            required
            options={teamOptions(options)}
          />
          <Submit>{t("T-2869")}</Submit>
        </OperationForm>
      ) : null}
      {market.status === "OPEN" && bettingEnabled ? (
        <PlaceBet context={context} market={market} options={options} teams={activeTeams(teams)} />
      ) : null}
    </li>
  );
}

export function Markets({
  context,
  competition,
  markets,
  teams,
  balances,
}: {
  context: PanelContext;
  competition: CompetitionRow;
  markets: MarketView[];
  teams: TeamRow[];
  balances: Map<string, number>;
}) {
  const active = activeTeams(teams);
  return (
    <Section title={tList("T-2805")[9]}>
      {!competition.bettingEnabled ? <p className="font-semibold">{t("T-2863")}</p> : null}
      {competition.startingCredits ? (
        <OperationForm context={context} operation="grant-credits">
          <Submit>{t("T-2864", { n: competition.startingCredits })}</Submit>
        </OperationForm>
      ) : null}

      <h3 className="text-titulo-md">{t("T-2872")}</h3>
      <ul className="m-0 grid list-none grid-cols-1 gap-1 p-0 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {active.map((team) => (
          <li
            key={team.id}
            className="flex items-center justify-between gap-2 border-b border-borde py-1"
          >
            <TeamChip team={team} />
            <span className="font-semibold tabular-nums">{balances.get(team.id) ?? 0}</span>
          </li>
        ))}
      </ul>

      <h3 className="text-titulo-md">{t("T-2865")}</h3>
      <CreateMarket context={context} teams={active} />

      {markets.length === 0 ? (
        <p className="text-tinta-suave">{t("T-2890")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {markets.map((market) => (
            <Market
              key={market.id}
              context={context}
              market={market}
              teams={teams}
              bettingEnabled={competition.bettingEnabled}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}
