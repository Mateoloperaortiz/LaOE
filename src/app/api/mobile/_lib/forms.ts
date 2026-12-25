import { getEdition } from "@/modules/events";
import { getPublicForm, HONEYPOT_FIELD, submitFormAs } from "@/modules/forms";
import type { Actor } from "@/modules/identity";
import { answerSurveyAs, getSurveyInviteForActor } from "@/modules/participation";
import { getPrivacyPolicyState } from "@/modules/system";
import { type CopyCode, t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { clientIp, userAgent } from "@/shared/lib/request";
import { nativeAnswers, nativeFields } from "./form-fields";
import {
  field,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  textRow,
} from "./model";

const surveyState = { NOT_FOUND: "T-1101", ANSWERED: "T-1099", EXPIRED: "T-1100" } as const;
const inviteId = /^[a-z0-9]{8,64}$/;
const surveyToken = /^[A-Za-z0-9_-]{24,64}$/;
const formSlug = /^[a-z0-9-]{2,60}$/;
const statuses = {
  CLOSED: "T-860",
  FULL: "T-861",
  DUPLICATE: "T-862",
  RATE_LIMITED: "T-863",
  CONSENT: "T-858",
  INVALID: "T-866",
  POLICY_PENDING: "T-1178",
} as const;

export async function surveyScreen(
  actor: Actor,
  key: string | { inviteId: string },
): Promise<MobileScreen> {
  if (actor.membershipStatus === "ON_LEAVE")
    return { title: t("T-1161"), subtitle: t("T-2041"), sections: [] };
  const invite = await getSurveyInviteForActor(actor.personId, key);
  if (invite.state !== "OPEN")
    return {
      title:
        invite.state === "NOT_FOUND"
          ? t("T-1161")
          : t("T-1095", { actividad: invite.occasionTitle }),
      subtitle: t(surveyState[invite.state]),
      sections: [],
    };
  const values: Record<string, string> =
    typeof key === "string" ? { token: key } : { invite: key.inviteId };
  return {
    title: t("T-1095", { actividad: invite.occasionTitle }),
    subtitle: t("T-1096"),
    sections: [
      {
        id: "survey",
        rows: [
          {
            id: "respond",
            title: t("T-1097"),
            action: {
              id: "survey.answer",
              label: t("T-1097"),
              values,
              fields: nativeFields(invite.fields),
            },
          },
        ],
      },
    ],
  };
}

type PublicForm = NonNullable<Awaited<ReturnType<typeof getPublicForm>>>;

async function thanksRows(form: PublicForm, params: URLSearchParams): Promise<MobileRow[]> {
  const rows: MobileRow[] = [
    { id: "thanks", title: form.thanks ? "" : t("T-859"), markdown: form.thanks || undefined },
  ];
  const { editionId } = form.parsedActions;
  const edition = params.get("inscrito") === "1" && editionId ? await getEdition(editionId) : null;
  if (!edition) return rows;
  rows.push(
    textRow("registered", t("T-867", { edición: `${edition.eventName} · ${edition.name}` })),
  );
  const ticket = params.get("entrada") ?? "";
  if (/^[A-Za-z0-9_-]{24}$/.test(ticket)) {
    const [open, save] = tList("T-5032");
    rows.push(link(`/entrada/${ticket}`, open, save));
  }
  return rows;
}

function answerRows(actor: Actor, slug: string, form: PublicForm): MobileRow[] {
  const visitor = form.audience === "PUBLIC",
    consent = visitor && form.consentRequired;
  const [first, last, email] = tList("T-851");
  return [
    ...(consent ? [link("/privacidad", t("T-865"))] : []),
    {
      id: "submit",
      title: t("T-852"),
      detail:
        form.audience === "MEMBERS"
          ? t("T-872", { nombre: actor.name, correo: actor.email })
          : undefined,
      action: {
        id: "form.submit",
        label: t("T-852"),
        values: { slug },
        fields: [
          ...(visitor
            ? [field("firstName", first), field("lastName", last), field("email", email, "email")]
            : []),
          ...nativeFields(form.parsedFields),
          ...(consent
            ? [{ name: "consent", type: "checkbox" as const, required: true, label: t("T-154") }]
            : []),
        ],
      },
    },
  ];
}

export async function publicFormScreen(
  actor: Actor,
  slug: string,
  url: URL,
): Promise<MobileScreen | null> {
  const [form, policy] = await Promise.all([getPublicForm(slug), getPrivacyPolicyState()]);
  if (!form) return null;
  let rows: MobileRow[];
  if (actor.membershipStatus === "ON_LEAVE") rows = [textRow("leave", t("T-2041"))];
  else if (url.searchParams.get("ok") === "1") rows = await thanksRows(form, url.searchParams);
  else if (form.state !== "OPEN") rows = [textRow("closed", t(statuses[form.state]))];
  else if (form.consentRequired && !policy.ready) rows = [textRow("policy", t("T-1178"))];
  else rows = answerRows(actor, slug, form);
  if (form.description.trim())
    rows.unshift({ id: "description", title: "", markdown: form.description });
  return { title: form.title, sections: [{ id: "form", rows }] };
}

export const formCommands: Record<string, MobileCommand> = {
  "survey.answer": {
    path: "/app/encuestas",
    async run(actor, v) {
      if (actor.membershipStatus === "ON_LEAVE") throw new DomainError(t("T-2041"));
      const key =
        v.invite && inviteId.test(v.invite)
          ? { inviteId: v.invite }
          : v.token && surveyToken.test(v.token)
            ? v.token
            : null;
      if (!key) throw new DomainError(t("T-1101"));
      const invite = await getSurveyInviteForActor(actor.personId, key);
      if (invite.state !== "OPEN") throw new DomainError(t(surveyState[invite.state]));
      const result = await answerSurveyAs(
        { personId: actor.personId, ip: null },
        key,
        nativeAnswers(v, invite.fields),
      );
      if (!result.ok) {
        if ("errors" in result)
          throw new DomainError(t((Object.values(result.errors)[0] ?? "T-866") as CopyCode));
        throw new DomainError(t(surveyState[result.state]));
      }
      return typeof key === "string" ? `/app/encuesta/${key}` : `/app/encuestas/${key.inviteId}`;
    },
  },
  "form.submit": {
    path: "/f",
    async run(actor, v) {
      const slug = v.slug ?? "";
      const form = formSlug.test(slug) ? await getPublicForm(slug) : null;
      if (!form) throw new DomainError(t("T-860"));
      const result = await submitFormAs(actor, form, {
        answers: nativeAnswers(v, form.parsedFields),
        identity: {
          firstName: v.firstName ?? "",
          lastName: v.lastName ?? "",
          email: v.email ?? "",
        },
        consent: v.consent === "on",
        honeypot: v[HONEYPOT_FIELD] ?? "",
        ip: await clientIp(),
        userAgent: await userAgent(),
      });
      if (!result.ok) {
        const message =
          result.code === "DUPLICATE"
            ? statuses.DUPLICATE
            : (Object.values(result.errors)[0] ?? statuses[result.code]);
        throw new DomainError(t(message as CopyCode));
      }
      const query = new URLSearchParams({ ok: "1" });
      if (result.registered) query.set("inscrito", "1");
      if (result.ticket) query.set("entrada", result.ticket);
      return `/f/${slug}?${query}`;
    },
  },
};
