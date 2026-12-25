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
import { commandAt, denied, invalid } from "./commands";
import {
  actionRow,
  emptySection,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  textRow,
} from "./model";

const trajectoryPath = "/app/yo/trayectoria";
const handoverPath = "/app/yo/empalme";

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
        actionRow(`${id}-revoke`, revoke, {
          id: "credential.revoke",
          label: revoke,
          values: { publicId: credential.publicId },
        }),
      );
    } else {
      section.rows.push(
        actionRow(id, item.title, {
          id: "credential.publish",
          label: publish,
          values: { kind, sourceId },
        }),
      );
    }
  }
  return {
    title,
    subtitle,
    sections: sections.size ? [...sections.values()] : [emptySection(empty)],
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
    rows.push(
      actionRow("edit", save, {
        id: "handover.save",
        label: save,
        values: { committeeId, roleCode, body },
        fields: [{ name: "body", label: name, type: "multiline" }],
      }),
    );
  if (doc.canEdit && body && !doc.verifiedAt)
    rows.push(
      actionRow("verify", verify, {
        id: "handover.verify",
        label: verify,
        values: { committeeId, roleCode },
      }),
    );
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
    rows.push(
      actionRow("give", give.replace("{edición}", editionLabel), {
        id: "handover.edition",
        label: submit,
        values,
        fields,
      }),
    );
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
    sections: sections.length ? sections : [emptySection(empty)],
  };
}

export const historyCommands: Record<string, MobileCommand> = {
  "credential.publish": commandAt(trajectoryPath, async (who, v) => {
    if (
      (v.kind !== "COMMITTEE" && v.kind !== "RECOGNITION") ||
      !v.sourceId ||
      v.sourceId.length > 64
    )
      throw invalid();
    await publishCredentialAs(who, { kind: v.kind, sourceId: v.sourceId });
  }),
  "credential.revoke": commandAt(trajectoryPath, async (who, v) => {
    if (!v.publicId || v.publicId.length > 64) throw invalid();
    await revokeCredentialAs(who, v.publicId);
  }),
  "handover.save": commandAt(handoverPath, async (who, v) => {
    if (!v.committeeId || !v.roleCode || typeof v.body !== "string") throw invalid();
    await saveHandoverAs(who, {
      committeeId: v.committeeId,
      roleCode: v.roleCode,
      body: v.body,
    });
  }),
  "handover.verify": commandAt(handoverPath, async (who, v) => {
    if (!v.committeeId || !v.roleCode) throw invalid();
    await verifyHandoverAs(who, {
      committeeId: v.committeeId,
      roleCode: v.roleCode,
    });
  }),
  "handover.edition": commandAt(handoverPath, async (who, v, actor) => {
    const item = (await myEditionHandovers(actor.personId)).find(
      (e) => e.editionId === v.editionId && e.roleCode === v.roleCode && !e.closed,
    );
    if (!item) throw denied();
    const answers = item.questions.map((_, i) => v[`answer${i}`] ?? "");
    await saveEditionHandoverAs(who, {
      editionId: item.editionId,
      roleCode: item.roleCode,
      answers,
    });
  }),
};
