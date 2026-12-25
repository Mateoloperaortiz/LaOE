import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { myPredictions, ticketStatusLabel } from "@/modules/predictions";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { PageHeader } from "../_ui/PageHeader";
import { Section } from "../_ui/Section";
import { placeParlayAction, placeSingleAction } from "./actions";

// Los pronósticos del Athletic en Mi OE (ADR-197): quien registró su asistencia a un partido
// pronostica con sus GH Points hasta que empieza, dentro del tope por partido. Se paga por bolsa.

const [
  pageTitle,
  intro,
  balanceText,
  remainingText,
  singleLabel,
  parlayLabel,
  stakeLabel,
  submitLabel,
  ticketsTitle,
  noTicketsText,
  noMatchesText,
  noPickLabel,
  placedText,
] = tList("T-5150");
export const metadata: Metadata = { title: pageTitle };

const CONTROL = "min-h-11 rounded-xl border border-borde bg-fondo px-3";

type Match = Awaited<ReturnType<typeof myPredictions>>["matches"][number];
type PickFormProps = { match: Match; markets: Match["markets"]; remaining: number };

function StakeField({ id, max }: { id: string; max: number }) {
  return (
    <label className="flex flex-col gap-1" htmlFor={id}>
      <span>{stakeLabel}</span>
      <input
        id={id}
        name="stake"
        type="number"
        min={1}
        max={max || undefined}
        required
        className={CONTROL}
      />
    </label>
  );
}

function SingleForm({ match, markets, remaining }: PickFormProps) {
  return (
    <form action={placeSingleAction} className="flex flex-col gap-2">
      <h3 className="font-semibold">{singleLabel}</h3>
      <input type="hidden" name="occasionId" value={match.id} />
      <label className="sr-only" htmlFor={`sencillo-${match.id}`}>
        {singleLabel}
      </label>
      <select id={`sencillo-${match.id}`} name="pick" required className={CONTROL}>
        {markets.map((market) => (
          <optgroup key={market.id} label={market.title}>
            {market.options.map((option) => (
              <option key={option.id} value={`${market.id}:${option.id}`}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <StakeField id={`sencillo-${match.id}-stake`} max={remaining} />
      <button type="submit" className="boton-primario self-start">
        {submitLabel}
      </button>
    </form>
  );
}

function ParlayForm({ match, markets, remaining }: PickFormProps) {
  return (
    <form action={placeParlayAction} className="flex flex-col gap-2">
      <h3 className="font-semibold">{parlayLabel}</h3>
      <input type="hidden" name="occasionId" value={match.id} />
      {markets.map((market) => (
        <div key={market.id} className="flex flex-col gap-1">
          <label htmlFor={`parley-${match.id}-${market.id}`}>{market.title}</label>
          <select
            id={`parley-${match.id}-${market.id}`}
            name="picks"
            defaultValue=""
            className={CONTROL}
          >
            <option value="">{noPickLabel}</option>
            {market.options.map((option) => (
              <option key={option.id} value={`${market.id}:${option.id}`}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      <StakeField id={`parley-${match.id}-stake`} max={remaining} />
      <button type="submit" className="boton-secundario self-start">
        {submitLabel}
      </button>
    </form>
  );
}

function MatchCard({ match, cap }: { match: Match; cap: number }) {
  const remaining = Math.max(cap - match.spent, 0);
  const markets = match.markets.filter((market) => market.status === "OPEN");
  return (
    <section
      aria-labelledby={`partido-${match.id}`}
      className="flex flex-col gap-4 rounded-tarjeta bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`partido-${match.id}`} className="titulo-seccion">
          {match.title}
        </h2>
        <p className="m-0 text-sm text-tinta-secundaria">
          {formatDateTime(match.startsAt)} · {remainingText.replace("{n}", String(remaining))}
        </p>
      </div>
      <SingleForm match={match} markets={markets} remaining={remaining} />
      {markets.length > 1 ? (
        <ParlayForm match={match} markets={markets} remaining={remaining} />
      ) : null}
    </section>
  );
}

export default async function PredictionsPage({ searchParams }: PageProps<"/app/pronosticos">) {
  const actor = await requireActor("/app/pronosticos");
  const query = await searchParams;
  const mine = await myPredictions(actor.personId);
  const error = single(query.error);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title={pageTitle} intro={intro}>
        <p className="font-semibold">{balanceText.replace("{n}", String(mine.balance))}</p>
      </PageHeader>
      <ErrorNotice>{error}</ErrorNotice>
      <DoneNotice>{!error && single(query.listo) === "1" ? placedText : null}</DoneNotice>
      {mine.matches.length === 0 ? <p className="text-tinta-secundaria">{noMatchesText}</p> : null}
      {mine.matches.map((match) => (
        <MatchCard key={match.id} match={match} cap={mine.cap ?? 0} />
      ))}
      <Section id="tus-pronosticos" title={ticketsTitle} gap={3}>
        {mine.tickets.length === 0 ? (
          <p className="text-tinta-secundaria">{noTicketsText}</p>
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {mine.tickets.map((ticket) => (
            <li key={ticket.id} className="flex flex-col gap-1 rounded-xl border border-borde p-3">
              <p className="m-0 font-semibold">
                {ticketStatusLabel(ticket.status)} · {ticket.stake}
                {ticket.payout ? ` → ${ticket.payout}` : ""}
              </p>
              <p className="m-0 text-tinta-secundaria">
                {ticket.picks.map((pick) => `${pick.marketTitle}: ${pick.optionLabel}`).join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
