import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { creativeMentoringFor, leaveCreativeFeedbackAs } from "@/modules/comms";
import type { Actor } from "@/modules/identity";
import { tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { commandAt } from "./commands";
import {
  actionRow,
  dots,
  emptySection,
  field,
  link,
  type MobileCommand,
  type MobileScreen,
} from "./model";

const marketingPath = "/app/mercadeo";

export async function marketingScreen(actor: Actor): Promise<MobileScreen> {
  const { pieces, canComment } = await creativeMentoringFor(actor.personId);
  const [title, , , notes, submit, empty] = tList("T-5186");
  const [position, prompt] = tList("T-5188");
  return {
    title,
    sections: pieces.length
      ? pieces.map((piece) => ({
          id: piece.id,
          title: piece.title,
          rows: [
            {
              ...link(`/api/piezas/${piece.id}`, piece.fileName, piece.directorName),
              meta: dots(
                position.replace("{n}", String(piece.position)),
                piece.publishedAt && formatDateTime(piece.publishedAt),
              ),
            },
            ...piece.notes.map((note) => ({
              id: note.id,
              title: note.author ?? notes,
              detail: note.body,
              meta: formatDateTime(note.createdAt),
            })),
            ...(canComment
              ? [
                  actionRow("feedback", notes, {
                    id: "marketing.feedback",
                    label: submit,
                    values: { id: createId(), piece: piece.id },
                    fields: [field("body", prompt, "multiline")],
                  }),
                ]
              : []),
          ],
        }))
      : [emptySection(empty)],
  };
}

export const marketingCommands: Record<string, MobileCommand> = {
  "marketing.feedback": commandAt(marketingPath, async (who, v) => {
    await leaveCreativeFeedbackAs(who, {
      id: v.id ?? "",
      pieceId: v.piece ?? "",
      body: v.body ?? "",
    });
    revalidatePath(marketingPath);
  }),
};
