import { checkInView, resolveOccasion } from "@/app/a/[publicId]/view";
import { cargoEnComite } from "@/app/app/_ui/PersonaTarjeta";
import { type Actor, getCarnetMetadata, issueCarnet } from "@/modules/identity";
import { excuseCell } from "@/modules/participation/admin";
import { canParticipate, getMyMembership, getPersonRecord } from "@/modules/people";
import { isStalePass, listPassesFor, walletAvailability } from "@/modules/wallet";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateRange, formatDateTime } from "@/shared/lib/dates";
import { link, type MobileField, type MobileRow, type MobileScreen, textRow } from "./model";

export function attendanceScreen(): MobileScreen {
  const [, , title] = tList("T-5052"),
    [scan, how] = tList("T-5054"),
    [card, detail, open] = tList("T-5056");
  return {
    title,
    subtitle: t("T-5053"),
    sections: [
      { id: "scanner", title: scan, rows: [textRow("instructions", how)] },
      { id: "card", title: card, rows: [link("/app/carnet", open, detail)] },
    ],
  };
}
export async function cardScreen(actor: Actor, url?: URL): Promise<MobileScreen> {
  if (!canParticipate(actor.membershipStatus))
    return {
      title: t("T-131"),
      subtitle: t("T-2042"),
      sections: [{ id: "home", rows: [link("/app", t("T-2043"))] }],
    };
  const [mine, who, card, credential, passes] = await Promise.all([
    getMyMembership(actor.personId),
    getPersonRecord(actor.personId),
    issueCarnet(actor.personId),
    getCarnetMetadata(actor.personId),
    listPassesFor(actor.personId),
  ]);
  const available = walletAvailability();
  const apple = passes.find((p) => p.platform === "APPLE"),
    google = passes.find((p) => p.platform === "GOOGLE");
  const walletRows: MobileRow[] = [];
  if (url?.searchParams.get("guardado") === "carnet")
    walletRows.push(textRow("saved", t("T-1195")));
  if (available.apple || available.google) walletRows.push(textRow("information", t("T-1190")));
  if (apple?.lastIssuedAt && isStalePass(apple, credential, mine.term?.id ?? null))
    walletRows.push(
      textRow("apple-stale", t("T-1196", { fecha: formatDateTime(apple.lastIssuedAt) })),
    );
  if (
    google &&
    !google.revokedAt &&
    (!google.issuedAt || isStalePass(google, credential, mine.term?.id ?? null))
  )
    walletRows.push(textRow("google-pending", t("T-1218")));
  if (available.apple) walletRows.push(link("/api/wallet/apple", t("T-1191"), t("T-1215")));
  if (available.google) walletRows.push(link("/api/wallet/google", t("T-1192"), t("T-1214")));
  if (credential)
    walletRows.push({
      id: "rotate-wallet",
      title: t("T-1193"),
      detail: t("T-1194"),
      action: {
        id: "wallet.rotate",
        label: t("T-1193"),
        fields: [{ name: "confirm", label: t("T-1194"), type: "checkbox", required: true }],
      },
    });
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
            title: who?.fullName?.trim() || actor.name,
            detail:
              mine.committees.map((i) => cargoEnComite(i, i.committeeName)).join(" · ") ||
              t("T-402"),
            qr: card.token,
            meta: [mine.term?.code, t("T-401", { fecha: formatDateTime(card.expiresAt) })]
              .filter(Boolean)
              .join(" · "),
          },
        ],
      },
      ...(walletRows.length ? [{ id: "wallet", title: t("T-1189"), rows: walletRows }] : []),
    ],
  };
}
export async function checkInScreen(actor: Actor, id: string, url: URL): Promise<MobileScreen> {
  const row = await resolveOccasion(id);
  if (!row) return { title: t("T-558"), subtitle: t("T-527"), sections: [] };
  const search = url.searchParams;
  const {
    view,
    existing,
    offerExcuse,
    excuseState,
    selectable,
    targeted,
    selectorLabels,
    boosterName,
    applied,
  } = await checkInView(
    actor,
    row,
    search.get("r") ?? "",
    search.get("b") ?? "",
    search.get("m") ?? "",
  );
  const [when, where, points] = tList("T-528");
  const details = [
    textRow("when", when, formatDateRange(row.startsAt, row.endsAt)),
    ...(row.location ? [textRow("where", where, row.location)] : []),
    textRow(
      "points",
      points,
      existing?.attendanceExtent === "PARTIAL" || existing?.status === "EXCUSED"
        ? t("T-3598")
        : row.points > 0
          ? t("T-529", { n: row.points })
          : t("T-530"),
    ),
  ];
  const rows: MobileRow[] = [];
  if (actor.membershipStatus === "ON_LEAVE") rows.push(textRow("leave", t("T-2041")));
  else if (view.kind === "message") {
    rows.push(textRow("result", view.text));
    if (existing?.attendanceExtent === "PARTIAL")
      rows.push(
        textRow("excuse", t("T-3581"), excuseCell(existing, excuseState?.status)),
        link(
          offerExcuse
            ? `/app/solicitudes?tipo=excusa&ocasion=${row.id}`
            : "/app/solicitudes#solicitudes",
          t(offerExcuse ? "T-3584" : "T-3589"),
        ),
      );
    if (applied) rows.push(textRow("booster", t("T-2462", { booster: boosterName(applied.kind) })));
  } else {
    const fields: MobileField[] = [];
    if (view.needsCode)
      fields.push({ name: "code", label: t("T-098"), type: "number", required: true });
    if (selectable.length)
      fields.push({
        name: "boosterId",
        label: t("T-2452"),
        type: "select",
        options: [
          { value: "", label: selectorLabels[0] },
          ...selectable.map((b) => ({
            value: b.id,
            label: selectorLabels[1]
              .replace("{booster}", boosterName(b.kind))
              .replace("{fecha}", formatDate(b.expiresAt)),
          })),
        ],
      });
    rows.push({
      id: "register",
      title: t("T-091"),
      detail: view.codeError ?? view.boosterError ?? undefined,
      action: {
        id: "checkIn",
        label: t("T-091"),
        fields,
        values: {
          publicId: row.publicId,
          code: search.get("c") ?? "",
          boosterId: targeted?.id ?? "",
        },
      },
    });
  }
  return {
    title: t("T-090", { "nombre de la actividad": row.title }),
    subtitle: t("T-534"),
    sections: [
      { id: "occasion", rows: details },
      { id: "check-in", rows },
    ],
  };
}
