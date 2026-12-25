import { passState } from "@/app/_lib/pass-state";
import { roleInCommittee } from "@/app/_lib/person-labels";
import { submitCheckIn } from "@/app/_lib/submit-check-in";
import { type CheckIn, checkInView, resolveOccasion } from "@/app/_reads/check-in";
import { type Actor, getCarnetMetadata, issueCarnet } from "@/modules/identity";
import { boosterName, boosterOptions, type OccasionRow } from "@/modules/participation";
import { excuseCell } from "@/modules/participation/admin";
import { canParticipate, getCurrentMembership, getPersonRecord } from "@/modules/people";
import { listPassesFor, walletAvailability } from "@/modules/wallet";
import { t, tList } from "@/shared/copy";
import { formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { invalid } from "./commands";
import {
  dots,
  field,
  filledSection,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  textRow,
} from "./model";

export function attendanceScreen(): MobileScreen {
  const [, , title] = tList("T-5052");
  const [scan, how] = tList("T-5054");
  const [card, detail, open] = tList("T-5056");
  return {
    title,
    subtitle: t("T-5053"),
    sections: [
      { id: "scanner", title: scan, rows: [textRow("instructions", how)] },
      { id: "card", title: card, rows: [link("/app/carnet", open, detail)] },
    ],
  };
}
function walletRows(
  passes: Awaited<ReturnType<typeof listPassesFor>>,
  credential: Awaited<ReturnType<typeof getCarnetMetadata>>,
  termId: string | null,
  justSaved: boolean,
): MobileRow[] {
  const available = walletAvailability();
  const { staleAppleSince, googlePending } = passState(passes, credential, termId);
  const rows: MobileRow[] = [];
  if (justSaved) rows.push(textRow("saved", t("T-1195")));
  if (available.apple || available.google) rows.push(textRow("information", t("T-1190")));
  if (staleAppleSince)
    rows.push(textRow("apple-stale", t("T-1196", { fecha: formatDateTime(staleAppleSince) })));
  if (googlePending) rows.push(textRow("google-pending", t("T-1218")));
  if (available.apple) rows.push(link("/api/wallet/apple", t("T-1191"), t("T-1215")));
  if (available.google) rows.push(link("/api/wallet/google", t("T-1192"), t("T-1214")));
  if (credential)
    rows.push({
      id: "rotate-wallet",
      title: t("T-1193"),
      detail: t("T-1194"),
      action: {
        id: "wallet.rotate",
        label: t("T-1193"),
        fields: [field("confirm", t("T-1194"), "checkbox")],
      },
    });
  return rows;
}

export async function cardScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  if (!canParticipate(actor.membershipStatus))
    return {
      title: t("T-131"),
      subtitle: t("T-2042"),
      sections: [{ id: "home", rows: [link("/app", t("T-2043"))] }],
    };
  const [mine, person, card, credential, passes] = await Promise.all([
    getCurrentMembership(actor.personId),
    getPersonRecord(actor.personId),
    issueCarnet(actor.personId),
    getCarnetMetadata(actor.personId),
    listPassesFor(actor.personId),
  ]);
  const wallet = walletRows(
    passes,
    credential,
    mine.term?.id ?? null,
    url.searchParams.get("guardado") === "carnet",
  );
  return {
    title: t("T-131"),
    subtitle: t("T-132"),
    sections: [
      {
        id: "card",
        title: tList("T-220")[0],
        style: "feature",
        rows: [
          {
            id: "credential",
            title: person?.fullName?.trim() || actor.name,
            detail:
              mine.committees.map((i) => roleInCommittee(i, i.committeeName)).join(" · ") ||
              t("T-402"),
            qr: card.token,
            meta: dots(mine.term?.code, t("T-401", { fecha: formatDateTime(card.expiresAt) })),
          },
        ],
      },
      ...filledSection("wallet", t("T-1189"), wallet),
    ],
  };
}

function detailRows(occasion: OccasionRow, pointsText: string): MobileRow[] {
  const [when, where, points] = tList("T-528");
  return [
    textRow("when", when, formatDateRange(occasion.startsAt, occasion.endsAt)),
    ...(occasion.location ? [textRow("where", where, occasion.location)] : []),
    textRow("points", points, pointsText),
  ];
}

function messageRows(text: string, checkIn: CheckIn): MobileRow[] {
  const { existing, excuseState, excuseLink, applied } = checkIn;
  const rows = [textRow("result", text)];
  if (existing?.attendanceExtent === "PARTIAL")
    rows.push(
      textRow("excuse", t("T-3581"), excuseCell(existing, excuseState?.status)),
      link(excuseLink.href, excuseLink.label),
    );
  if (applied) rows.push(textRow("booster", t("T-2462", { booster: boosterName(applied.kind) })));
  return rows;
}

function formRow(
  publicId: string,
  code: string,
  view: Extract<CheckIn["view"], { kind: "form" }>,
  { selectable, targeted }: CheckIn,
): MobileRow {
  const fields: MobileField[] = view.needsCode ? [field("code", t("T-098"), "number")] : [];
  if (selectable.length)
    fields.push({
      name: "boosterId",
      label: t("T-2452"),
      type: "select",
      options: boosterOptions(selectable),
    });
  return {
    id: "register",
    title: t("T-091"),
    detail: view.codeError ?? view.boosterError ?? undefined,
    action: {
      id: "checkIn",
      label: t("T-091"),
      fields,
      values: { publicId, code, boosterId: targeted?.id ?? "" },
    },
  };
}

export async function checkInScreen(actor: Actor, id: string, url: URL): Promise<MobileScreen> {
  const occasion = await resolveOccasion(id);
  if (!occasion) return { title: t("T-558"), subtitle: t("T-527"), sections: [] };
  const param = (name: string) => url.searchParams.get(name) ?? "";
  const checkIn = await checkInView(actor, occasion, param("r"), param("b"), param("m"));
  const { view } = checkIn;
  let rows: MobileRow[];
  if (actor.membershipStatus === "ON_LEAVE") rows = [textRow("leave", t("T-2041"))];
  else if (view.kind === "message") rows = messageRows(view.text, checkIn);
  else rows = [formRow(occasion.publicId, param("c"), view, checkIn)];
  return {
    title: t("T-090", { "nombre de la actividad": occasion.title }),
    subtitle: t("T-534"),
    sections: [
      { id: "occasion", rows: detailRows(occasion, checkIn.pointsText) },
      { id: "check-in", rows },
    ],
  };
}

export const attendanceCommands: Record<string, MobileCommand> = {
  checkIn: {
    path: "/app/asistencia",
    async run(actor, values) {
      const path = await submitCheckIn(actor, {
        publicId: values.publicId ?? "",
        code: values.code,
        boosterId: values.boosterId,
      });
      if (!path) throw invalid();
      return path;
    },
  },
};
