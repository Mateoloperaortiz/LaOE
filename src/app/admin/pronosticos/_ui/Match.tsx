import { type listPredictionMatches, marketStatusLabel } from "@/modules/predictions";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import {
  cancelMarketAction,
  createMarketAction,
  openMarketAction,
  resolveMarketAction,
} from "../actions";

type MatchData = Awaited<ReturnType<typeof listPredictionMatches>>[number];
type MarketData = MatchData["markets"][number];

const TONE = {
  DRAFT: "neutral",
  OPEN: "warning",
  RESOLVED: "success",
  CANCELLED: "error",
} as const;

/** En uno cancelado solo queda anular a mano lo que todavía no se haya devuelto. */
type Phase = "BEFORE" | "STARTED" | "CANCELLED";

function phaseOf(match: MatchData, now: Date): Phase {
  if (match.cancelled) return "CANCELLED";
  return match.startsAt <= now ? "STARTED" : "BEFORE";
}

function MarketActions({ market, phase }: { market: MarketData; phase: Phase }) {
  const labels = tList("T-5147");
  return (
    <div className="flex flex-wrap items-end gap-2">
      {market.status === "DRAFT" && phase === "BEFORE" ? (
        <form action={openMarketAction}>
          <input type="hidden" name="marketId" value={market.id} />
          <Button type="submit" area="operation">
            {labels[4]}
          </Button>
        </form>
      ) : null}
      {market.status === "OPEN" && phase === "STARTED" ? (
        <form action={resolveMarketAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="marketId" value={market.id} />
          <Field id={`resultado-${market.id}`} label={labels[6]}>
            <Select id={`resultado-${market.id}`} name="optionId" required>
              {market.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" area="operation">
            {labels[7]}
          </Button>
        </form>
      ) : null}
      {market.status === "DRAFT" || market.status === "OPEN" ? (
        <form action={cancelMarketAction}>
          <input type="hidden" name="marketId" value={market.id} />
          <Button type="submit" variant="secondary" area="operation">
            {labels[5]}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function Market({
  market,
  phase,
  managed,
}: {
  market: MarketData;
  phase: Phase;
  managed: boolean;
}) {
  const labels = tList("T-5147");
  return (
    <article aria-label={market.title} className="flex flex-col gap-2 border-l-2 border-borde pl-3">
      <p className="m-0 flex flex-wrap items-center gap-2 font-semibold">
        {market.title}
        <Badge tone={TONE[market.status]}>{marketStatusLabel(market.status)}</Badge>
        <span className="text-sm font-normal text-tinta-secundaria">
          {labels[8].replace("{n}", String(market.pool))}
        </span>
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {market.options.map((option) => (
          <li key={option.id}>
            {option.label} · {option.pool}
            {market.winningOptionId === option.id ? ` · ${labels[11]}` : ""}
          </li>
        ))}
      </ul>
      {managed ? <MarketActions market={market} phase={phase} /> : null}
    </article>
  );
}

function NewMarketForm({ occasionId }: { occasionId: string }) {
  const [heading, titleLabel, optionsLabel, createLabel] = tList("T-5147");
  return (
    <form action={createMarketAction} className="flex max-w-xl flex-col gap-3">
      <h3 className="font-semibold">{heading}</h3>
      <input type="hidden" name="occasionId" value={occasionId} />
      <Field id={`que-${occasionId}`} label={titleLabel}>
        <TextInput id={`que-${occasionId}`} name="title" required minLength={2} maxLength={160} />
      </Field>
      <Field id={`opciones-${occasionId}`} label={optionsLabel}>
        <TextArea id={`opciones-${occasionId}`} name="options" rows={3} required />
      </Field>
      <Button type="submit" variant="secondary" area="operation" className="self-start">
        {createLabel}
      </Button>
    </form>
  );
}

/** `managed`: quien mira lidera el Athletic y maneja los pronósticos. */
export function Match({ match, now, managed }: { match: MatchData; now: Date; managed: boolean }) {
  const phase = phaseOf(match, now);
  const parlayPoolLabel = tList("T-5147")[9];
  return (
    <section
      aria-labelledby={`partido-${match.id}`}
      className="flex flex-col gap-4 rounded-tarjeta border-2 border-borde p-4"
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={`partido-${match.id}`} className="text-display-md">
            {match.title}
          </h2>
          {match.cancelled ? <Badge tone="error">{tList("T-568")[3]}</Badge> : null}
        </div>
        <p className="m-0 text-sm text-tinta-secundaria">
          {formatDateTime(match.startsAt)} ·{" "}
          {parlayPoolLabel.replace("{n}", String(match.parlayPool))}
        </p>
      </header>
      {match.markets.map((market) => (
        <Market key={market.id} market={market} phase={phase} managed={managed} />
      ))}
      {managed && phase === "BEFORE" ? <NewMarketForm occasionId={match.id} /> : null}
    </section>
  );
}
