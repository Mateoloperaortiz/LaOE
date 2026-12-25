import { z } from "zod";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { competitionAnnouncement } from "../schema";
import type { CompetitionActor } from "./access";
import { inCompetition, openCompetition } from "./command-scope";
import { ANNOUNCEMENT_LEVELS } from "./showcase-pure";

// --- Anuncios ------------------------------------------------------------------------------------

const announcementInputSchema = z.object({
  message: z.string().trim().min(1).max(280),
  level: z.enum(ANNOUNCEMENT_LEVELS).default("INFO"),
});
type AnnouncementInput = z.input<typeof announcementInputSchema>;

export async function createAnnouncement(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: AnnouncementInput,
): Promise<{ id: string }> {
  await openCompetition(ctx, actor, competitionId);
  const input = announcementInputSchema.parse(raw);
  const row = await writtenRow(
    ctx.tx
      .insert(competitionAnnouncement)
      .values({ competitionId, ...input, createdById: actor.personId })
      .returning({ id: competitionAnnouncement.id }),
  );
  await ctx.audit({
    action: "competition.announcement.create",
    entityType: "competition_announcement",
    entityId: row.id,
    after: input,
  });
  return row;
}

export async function setAnnouncementActive(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  announcementId: string,
  active: boolean,
): Promise<void> {
  await openCompetition(ctx, actor, competitionId);
  await requireRow(
    ctx.tx
      .update(competitionAnnouncement)
      .set({ active })
      .where(inCompetition(competitionAnnouncement, competitionId, announcementId))
      .returning({ id: competitionAnnouncement.id }),
    t("T-2764"),
  );
  await ctx.audit({
    action: "competition.announcement.active",
    entityType: "competition_announcement",
    entityId: announcementId,
    after: { active },
  });
}
