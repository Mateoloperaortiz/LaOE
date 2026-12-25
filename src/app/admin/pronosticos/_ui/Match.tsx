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

function MarketActions({ market, started }: { market: MarketData; started: boolean }) {
  const labels = tList("T-5147");
  return (
    <div className="flex flex-wrap items-end gap-2">
      {market.status === "DRAFT" && !started ? (
        <form action={openMarketAction}>
          <input type="hidden" name="marketId" value={market.id} />
          <Button type="submit" area="operation">
            {labels[4]}
          </Button>
        </form>
      ) : null}
      {market.status === "OPEN" && started ? (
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
  started,
  managed,
}: {
  market: MarketData;
  started: boolean;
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
      {managed ? <MarketActions market={market} started={started} /> : null}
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

/** Un partido con sus pronósticos; `managed` es si quien mira lidera el Athletic y los maneja. */
export function Match({ match, now, managed }: { match: MatchData; now: Date; managed: boolean }) {
  const started = match.startsAt <= now;
  const parlayPoolLabel = tList("T-5147")[9];
  return (
    <section
      aria-labelledby={`partido-${match.id}`}
      className="flex flex-col gap-4 rounded-tarjeta border-2 border-borde p-4"
    >
      <header className="flex flex-col gap-1">
        <h2 id={`partido-${match.id}`} className="text-display-md">
          {match.title}
        </h2>
        <p className="m-0 text-sm text-tinta-secundaria">
          {formatDateTime(match.startsAt)} ·{" "}
          {parlayPoolLabel.replace("{n}", String(match.parlayPool))}
        </p>
      </header>
      {match.markets.map((market) => (
        <Market key={market.id} market={market} started={started} managed={managed} />
      ))}
      {managed && !started ? <NewMarketForm occasionId={match.id} /> : null}
    </section>
  );
}
