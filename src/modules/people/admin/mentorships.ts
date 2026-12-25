import { runCommand } from "@/db/tx";
import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { tList } from "@/shared/copy";
import {
  assignMentor,
  getMentorship,
  listMentorshipOptions,
  listMentorships,
  type MentorshipInput,
  type MentorshipRow,
  mentorshipInputSchema,
  reassignMentor,
  removeMentorship,
} from "../domain/mentorship";

// Padrinos (ADR-185): ADMIN asigna a cada nuevo del semestre un veterano o un egresado con acceso.

const [
  mentorshipsPlural,
  mentorshipSingular,
  menteeLabel,
  mentorLabel,
  mentorshipTermLabel,
  removeMentorshipLabel,
] = tList("T-5017");

export const mentorshipsResource: ResourceDefinition<MentorshipRow, MentorshipInput> = {
  key: "padrinos",
  names: { plural: mentorshipsPlural, singular: mentorshipSingular },
  basePath: "/admin/personas/padrinos",
  columns: [
    { key: "mentee", label: menteeLabel, render: (row) => row.menteeName },
    { key: "mentor", label: mentorLabel, render: (row) => row.mentorName },
    { key: "term", label: mentorshipTermLabel, render: (row) => row.termCode },
  ],
  schema: mentorshipInputSchema,
  fields: async () => {
    const options = await listMentorshipOptions();
    return [
      {
        name: "menteeId",
        label: menteeLabel,
        type: "select",
        required: true,
        lockedOnEdit: true,
        options: options.mentees,
      },
      {
        name: "mentorId",
        label: mentorLabel,
        type: "select",
        required: true,
        options: options.mentors,
      },
    ];
  },
  list: listMentorships,
  get: getMentorship,
  toFormValues: (row) => ({ menteeId: row.menteeId, mentorId: row.mentorId }),
  create: (actor, input) => runCommand(actor, (ctx) => assignMentor(ctx, input)),
  update: (actor, id, input) => runCommand(actor, (ctx) => reassignMentor(ctx, id, input)),
  rowActions: [{ key: "remove", label: removeMentorshipLabel }],
  runRowAction: async (actor, actionKey, id) => {
    if (actionKey === "remove") await runCommand(actor, (ctx) => removeMentorship(ctx, id));
  },
  personalData: true,
  exportRow: (row) => ({
    ahijado: row.menteeName,
    padrino: row.mentorName,
    semestre: row.termCode,
  }),
};
