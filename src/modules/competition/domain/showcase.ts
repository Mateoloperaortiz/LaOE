import { listCaptainNames } from "./crew-reads";
import { creditBalances, listMarkets } from "./market-reads";
import { publicMemo } from "./public-memo";
import { getCompetitionBySlug, listAnnouncements, listTeams } from "./reads";
import { getLiveRotations } from "./schedule-reads";
import { listStandings } from "./score-reads";
import { type Showcase, type ShowcaseBody, showcaseSchema, toShowcase } from "./showcase-pure";

// La vitrina pública (ADR-090): un resultado por slug durante 3 segundos.

const memo = publicMemo<ShowcaseBody | null>();

async function build(slug: string): Promise<ShowcaseBody | null> {
  const row = await getCompetitionBySlug(slug);
  if (!row || row.status === "DRAFT") return null;
  const [teams, standings, rotations, announcements, markets, balances, captains] =
    await Promise.all([
      listTeams(row.id),
      listStandings(row.id),
      getLiveRotations(row.id),
      listAnnouncements(row.id, { onlyActive: true }),
      row.bettingEnabled ? listMarkets(row.id) : Promise.resolve([]),
      row.bettingEnabled ? creditBalances(row.id) : Promise.resolve(new Map<string, number>()),
      // Los nombres de los capitanes solo se leen si están publicados (ADR-095).
      row.showCaptains ? listCaptainNames(row.id) : Promise.resolve([]),
    ]);
  return toShowcase({
    competition: row,
    teams,
    standings,
    rotations,
    announcements,
    markets,
    balances,
    captains,
  });
}

/** La vitrina de una competencia pública, con `serverNow` estampado; `null` si no existe o es DRAFT. */
export async function getShowcase(slug: string, now = new Date()): Promise<Showcase | null> {
  const body = await memo.read(slug, now, () => build(slug));
  return body ? showcaseSchema.parse({ ...body, serverNow: now.toISOString() }) : null;
}

/** Solo para pruebas. */
export const clearShowcaseMemo = memo.clear;
