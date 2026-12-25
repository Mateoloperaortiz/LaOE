import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import { myPredictions, placePredictionAs, ticketStatusLabel } from "@/modules/predictions";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const base = "/app/pronosticos";

export async function predictionsScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const mine = await myPredictions(actor.personId);
  const [
    title,
    intro,
    balance,
    remaining,
    single,
    parlay,
    amount,
    submit,
    history,
    empty,
    none,
    skip,
    saved,
  ] = tList("T-5150");
  const sections: MobileSection[] = [
    {
      id: "balance",
      style: "feature",
      rows: [textRow("balance", balance.replace("{n}", String(mine.balance)))],
    },
  ];
  if (url.searchParams.get("listo") === "1")
    sections.push({ id: "saved", rows: [textRow("saved", saved)] });
  if (!mine.matches.length) sections.push({ id: "empty", rows: [textRow("empty", none)] });
  for (const match of mine.matches) {
    const markets = match.markets.filter((market) => market.status === "OPEN");
    const options = markets.flatMap((market) =>
      market.options.map((option) => ({
        value: market.id + ":" + option.id,
        label: market.title + " · " + option.label,
      })),
    );
    const cap = Math.max((mine.cap ?? 0) - match.spent, 0);
    const rows: MobileRow[] = [
      textRow("match", formatDateTime(match.startsAt), remaining.replace("{n}", String(cap))),
    ];
    const stake: MobileField = { name: "stake", type: "number", label: amount, required: true };
    if (options.length && cap > 0 && mine.balance > 0) {
      rows.push({
        id: "single",
        title: single,
        action: {
          id: "prediction.place",
          label: submit,
          values: { occasionId: match.id },
          fields: [{ name: "pick", label: single, type: "select", required: true, options }, stake],
        },
      });
      if (markets.length > 1)
        rows.push({
          id: "parlay",
          title: parlay,
          action: {
            id: "prediction.place",
            label: submit,
            values: { occasionId: match.id },
            fields: [
              ...markets.map(
                (market): MobileField => ({
                  name: "market." + market.id,
                  type: "select",
                  label: market.title,
                  options: [
                    { value: "", label: skip },
                    ...market.options.map((option) => ({ value: option.id, label: option.label })),
                  ],
                }),
              ),
              stake,
            ],
          },
        });
    }
    sections.push({ id: match.id, title: match.title, rows });
  }
  sections.push({
    id: "tickets",
    title: history,
    rows: mine.tickets.length
      ? mine.tickets.map((ticket) => ({
          id: ticket.id,
          title:
            ticketStatusLabel(ticket.status) +
            " · " +
            ticket.stake +
            (ticket.payout ? " → " + ticket.payout : ""),
          detail: ticket.picks
            .map((pick) => pick.marketTitle + ": " + pick.optionLabel)
            .join(" · "),
        }))
      : [textRow("empty", empty)],
  });
  return { title, subtitle: intro, sections };
}

export const placePredictionCommand: MobileCommand = {
  path: base,
  async run(actor, values) {
    const stake = Number(values.stake);
    if (!Number.isSafeInteger(stake) || stake < 1) throw new DomainError(t("T-260"));
    const pieces = values.pick
      ? [values.pick.split(":")]
      : Object.entries(values)
          .filter(([k, v]) => k.startsWith("market.") && v)
          .map(([k, v]) => [k.slice(7), v]);
    if ((!values.pick && pieces.length < 2) || pieces.some((p) => p.length !== 2 || !p[0] || !p[1]))
      throw new DomainError(t("T-260"));
    try {
      await placePredictionAs(await actorContext(actor), {
        occasionId: values.occasionId ?? "",
        stake,
        picks: pieces.map(([marketId, optionId]) => ({ marketId: marketId!, optionId: optionId! })),
      });
    } catch (error) {
      if (error instanceof z.ZodError) throw new DomainError(t("T-260"));
      throw error;
    }
    return base + "?listo=1";
  },
};
