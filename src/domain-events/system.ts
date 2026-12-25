import { z } from "zod";
import { defineEvent } from "./define";

export const personDataExported = defineEvent(
  "person.data-exported",
  z.object({ actorId: z.string().min(1), personId: z.string().min(1) }),
);
