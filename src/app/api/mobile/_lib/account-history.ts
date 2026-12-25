import { actorContext } from "@/app/_lib/actor";
import { getEnv } from "@/env";
import {
  linkedInAddUrl,
  listTrajectory,
  publishCredentialAs,
  revokeCredentialAs,
} from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { listHandoverDocsFor, saveHandoverAs, verifyHandoverAs } from "@/modules/people";
import { myEditionHandovers, saveEditionHandoverAs } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const trajectory = "/app/yo/trayectoria";
const handover = "/app/yo/empalme";

export async function trajectoryScreen(actor: Actor): Promise<MobileScreen> {
  const items = await listTrajectory(actor.personId);
  const [title, subtitle, empty] = tList("T-4947");
  const [publish, revoke, view, linkedIn, published] = tList("T-4948");
  const sections = new Map<string, MobileSection>();
  for (const item of items) {
    let section = sections.get(item.termCode);
    if (!section) {
      section = { id: item.termCode, title: item.termCode, rows: [] };
      sections.set(item.termCode, section);
    }
    const { kind, sourceId, credential } = item;
    const id = `${kind}-${sourceId}`;
    if (credential) {
      const url = new URL(`/verificar/${credential.publicId}`, getEnv().APP_URL);
      const linked = linkedInAddUrl({
        title: item.title,
        organization: t("T-001"),
        publishedAt: credential.publishedAt,
        url: url.href,
        certId: credential.publicId,
      });
      section.rows.push(
        { id, title: item.title, meta: published, href: url.pathname },
        { ...link(url.pathname, view), id: `${id}-public` },
        { ...link(linked, linkedIn), id: `${id}-linkedin` },
        {
          id: `${id}-revoke`,
          title: revoke,
          action: {
            id: "credential.revoke",
            label: revoke,
            values: { publicId: credential.publicId },
          },
        },
      );
    } else {
      section.rows.push({
        id,
        title: item.title,
        action: { id: "credential.publish", label: publish, values: { kind, sourceId } },
      });
    }
  }
  return {
    title,
    subtitle,
    sections: sections.size
      ? [...sections.values()]
      : [{ id: "empty", rows: [textRow("empty", empty)] }],
  };
}

type HandoverDoc = Awaited<ReturnType<typeof listHandoverDocsFor>>[number];
type EditionHandover = Awaited<ReturnType<typeof myEditionHandovers>>[number];

function docSection(doc: HandoverDoc): MobileSection {
  const [save, verify, unverified, missing, writer] = tList("T-4955");
  const { committeeId, roleCode, body } = doc;
  const name = `${doc.roleLabel} · ${doc.committeeName}`;
  const state = doc.verifiedAt
    ? t("T-4959", { fecha: formatDate(doc.verifiedAt), nombre: doc.verifiedByName ?? "" })
    : unverified;
  const rows: MobileRow[] = [textRow("document", state, body || `${missing} ${writer}`)];
  if (doc.canEdit)
    rows.push({
      id: "edit",
      title: save,
      action: {
        id: "handover.save",
        label: save,
        values: { committeeId, roleCode, body },
        fields: [{ name: "body", label: name, type: "multiline" }],
      },
    });
  if (doc.canEdit && body && !doc.verifiedAt)
    rows.push({
      id: "verify",
      title: verify,
      action: { id: "handover.verify", label: verify, values: { committeeId, roleCode } },
    });
  return { id: `${committeeId}-${roleCode}`, title: name, rows };
}

function editionSection(item: EditionHandover): MobileSection {
  const [, give, receive, submit] = tList("T-5139");
  const { editionId, roleCode, received, receivedLabel, editionLabel } = item;
  const rows: MobileRow[] = [];
  if (received && receivedLabel) {
    rows.push(textRow("received", receive.replace("{edición}", receivedLabel)));
    for (const [index, { question, answer }] of received.answers.entries())
      if (answer) rows.push(textRow(`answer-${index}`, question, answer));
  }
  if (!item.closed) {
    const values: Record<string, string> = { editionId, roleCode };
    const fields = item.questions.map((label, index) => {
      const name = `answer${index}`;
      values[name] = item.entry?.answers.find((a) => a.question === label)?.answer ?? "";
      return { name, label, type: "multiline" as const };
    });
    rows.push({
      id: "give",
      title: give.replace("{edición}", editionLabel),
      action: { id: "handover.edition", label: submit, values, fields },
    });
  }
  return { id: `${editionId}-${roleCode}`, title: `${item.roleLabel} · ${editionLabel}`, rows };
}

export async function handoverScreen(actor: Actor): Promise<MobileScreen> {
  const [docs, editions] = await Promise.all([
    listHandoverDocsFor(actor.personId),
    myEditionHandovers(actor.personId),
  ]);
  const [title, subtitle, empty] = tList("T-4954");
  const sections = [
    ...docs.map(docSection),
    ...(editions.length ? [{ id: "editions", title: tList("T-5139")[0], rows: [] }] : []),
    ...editions.map(editionSection),
  ];
  return {
    title,
    subtitle,
    sections: sections.length ? sections : [{ id: "empty", rows: [textRow("empty", empty)] }],
  };
}

export const historyActions: Record<string, MobileCommand> = {
  "credential.publish": {
    path: trajectory,
    async run(actor, v) {
      if (
        (v.kind !== "COMMITTEE" && v.kind !== "RECOGNITION") ||
        !v.sourceId ||
        v.sourceId.length > 64
      )
        throw new DomainError(t("T-4357"));
      await publishCredentialAs(await actorContext(actor), { kind: v.kind, sourceId: v.sourceId });
      return trajectory;
    },
  },
  "credential.revoke": {
    path: trajectory,
    async run(actor, v) {
      if (!v.publicId || v.publicId.length > 64) throw new DomainError(t("T-4357"));
      await revokeCredentialAs(await actorContext(actor), v.publicId);
      return trajectory;
    },
  },
  "handover.save": {
    path: handover,
    async run(actor, v) {
      if (!v.committeeId || !v.roleCode || typeof v.body !== "string")
        throw new DomainError(t("T-4357"));
      await saveHandoverAs(await actorContext(actor), {
        committeeId: v.committeeId,
        roleCode: v.roleCode,
        body: v.body,
      });
      return handover;
    },
  },
  "handover.verify": {
    path: handover,
    async run(actor, v) {
      if (!v.committeeId || !v.roleCode) throw new DomainError(t("T-4357"));
      await verifyHandoverAs(await actorContext(actor), {
        committeeId: v.committeeId,
        roleCode: v.roleCode,
      });
      return handover;
    },
  },
  "handover.edition": {
    path: handover,
    async run(actor, v) {
      const item = (await myEditionHandovers(actor.personId)).find(
        (e) => e.editionId === v.editionId && e.roleCode === v.roleCode && !e.closed,
      );
      if (!item) throw new DomainError(t("T-412"));
      const answers = item.questions.map((_, i) => v[`answer${i}`] ?? "");
      await saveEditionHandoverAs(await actorContext(actor), {
        editionId: item.editionId,
        roleCode: item.roleCode,
        answers,
      });
      return handover;
    },
  },
};
